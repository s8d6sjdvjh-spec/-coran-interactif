const $ = (s) => document.querySelector(s);
const RECITERS = {
  husary: { name: "Mahmoud Khalil Al-Husary" },
  alafasy: { name: "Mishary Rashid Al-Afasy" }
};
let catalogue = [], surah = null, surahData = null;
let selected = new Set(), anchor = null, reciter = "husary";
let repeatCount = 1, repeatRun = 1, sequence = [], position = 0, pass = 1;
let playing = false, paused = false, timer = null, transitionMode = "pause";
const audio = $("#audio");

function setStatus(s) { $("#status").textContent = s; }
function updatePlaybackControls() {
  const button = $("#playToggle");
  if (!button) return;
  button.classList.toggle("is-playing", playing && !paused);
  button.setAttribute("aria-label", playing && !paused ? "Mettre en pause" : paused ? "Reprendre la lecture" : "Lire");
}

function updateControls() {
  $("#repeatButton").innerHTML = '<span class="repeat-glyph" aria-hidden="true">⟳</span><strong>' + repeatCount + '</strong>';
  $("#repeatButton").setAttribute("aria-label", `Répéter la sélection ${repeatCount} fois. Touchez pour passer à ${repeatCount >= 10 ? 1 : repeatCount + 1} fois.`);
  const ordered = [...selected].sort((a,b)=>a-b).map(i=>i+1);
  updatePlaybackControls();
  $("#selectionInfo").textContent = selected.size
    ? `Sélection : ${selected.size} verset(s) — ${ordered.join(", ")}`
    : "Aucune sélection";
}
async function initCatalogue() {
  const r = await fetch("./catalogue.json");
  if (!r.ok) throw new Error("Catalogue des sourates introuvable.");
  const c = await r.json();
  catalogue = c.surahs || [];
  const select = $("#surahSelect");
  select.replaceChildren();
  catalogue.sort((a,b)=>a.number-b.number).forEach(item => {
    const option = document.createElement("option");
    option.value = String(item.number);
    option.textContent = `${item.number} — ${item.name}`;
    select.append(option);
  });
  const first = catalogue.find(x=>x.number===100) || catalogue[0];
  if (!first) throw new Error("Aucune sourate n’est inscrite au catalogue.");
  await loadSurah(first.number);
}

/* Détourage des deux mosquées : suppression du damier clair imprimé dans le PNG.
   Les deux découpes restent transparentes afin de laisser apparaître le fond bleu du site. */
let mosqueArtworkPromise = null;
function prepareMosqueArtwork() {
  if (mosqueArtworkPromise) return mosqueArtworkPromise;
  mosqueArtworkPromise = new Promise((resolve, reject) => {
    const source = new Image();
    source.onload = () => {
      try {
        const makeCutout = (top, height) => {
          const canvas = document.createElement("canvas");
          canvas.width = source.naturalWidth;
          canvas.height = height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(source, 0, top, source.naturalWidth, height, 0, 0, canvas.width, canvas.height);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const px = frame.data;
          let minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0;
          for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              const i = (y * canvas.width + x) * 4;
              const r = px[i], g = px[i + 1], b = px[i + 2];
              const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
              // Le damier source est neutre (blanc/gris clair), contrairement aux pierres dorées.
              if (hi - lo < 13 && lo > 182) {
                px[i + 3] = 0;
              } else if (px[i + 3] > 0) {
                minX = Math.min(minX, x); minY = Math.min(minY, y);
                maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
              }
            }
          }
          ctx.putImageData(frame, 0, 0);
          if (maxX <= minX || maxY <= minY) throw new Error("Détourage de la mosquée impossible.");
          const trimmed = document.createElement("canvas");
          trimmed.width = maxX - minX + 1;
          trimmed.height = maxY - minY + 1;
          trimmed.getContext("2d").putImageData(
            ctx.getImageData(minX, minY, trimmed.width, trimmed.height), 0, 0
          );
          return trimmed.toDataURL("image/png");
        };
        resolve({
          day: makeCutout(190, 570),
          night: makeCutout(820, 600)
        });
      } catch (error) { reject(error); }
    };
    source.onerror = () => reject(new Error("Illustration des mosquées introuvable."));
    source.src = "./assets/Ajout%20des%20mosque%CC%81es%20jour%20et%20nuit.png";
  });
  return mosqueArtworkPromise;
}
async function applyMosqueArtwork() {
  const masthead = document.querySelector(".masthead");
  const footer = document.querySelector(".page-footer");
  if (surah !== 100 && surah !== 101) {
    if (masthead) masthead.style.backgroundImage = "";
    if (footer) footer.style.backgroundImage = "";
    return;
  }
  try {
    const art = await prepareMosqueArtwork();
    if (masthead) masthead.style.backgroundImage = `url("${art.day}")`;
    if (footer) footer.style.backgroundImage = `url("${art.night}")`;
  } catch (error) {
    setStatus("Les illustrations architecturales n’ont pas pu être préparées : " + error.message);
  }
}

async function loadSurah(number) {
  stopAudio();
  selected.clear(); anchor = null;
  const entry = catalogue.find(x=>x.number===Number(number));
  if (!entry) throw new Error(`La sourate ${number} n’est pas inscrite au catalogue.`);
  const r = await fetch(entry.data);
  if (!r.ok) throw new Error(`Données de la sourate ${number} introuvables.`);
  const data = await r.json();
  if (!Array.isArray(data.verses) || !data.verses.length) throw new Error("Le fichier de la sourate ne contient pas de versets.");
  surah = Number(number); surahData = data;
  document.body.classList.toggle("surah-fond-bleu", surah === 100 || surah === 101);
  await applyMosqueArtwork();
  $("#surahTitle").textContent = `Sourate ${surah} — ${data.name}`;
  $("#surahSubtitle").textContent = `« ${data.title} » · ${data.verses.length} versets`;
  $("#surahArabic").textContent = data.basmala || "";
  $("#surahSelect").value = String(surah);
  const poster = $("#poster");
  if (data.poster) {
    poster.src = data.poster;
    $("#posterWrap").hidden = false;
  } else {
    poster.removeAttribute("src");
    $("#posterWrap").hidden = true;
  }
  renderVerses(); updateControls();
  setStatus(`Sourate ${surah} chargée. La sélection est toujours contiguë : touchez une vignette pour définir ou ajuster ses bornes.`);
  updateOfflineStatus();
}
function renderVerses() {
  const grid=$("#verseGrid"); grid.replaceChildren();
  surahData.verses.forEach((v,i)=>{
    const card=document.createElement("article");
    card.className="tile";
    const isSelected=selected.has(i);
    if(isSelected) card.classList.add("selected");
    if(playing && sequence[position]===i) card.classList.add("active");

    const play=document.createElement("button");
    play.type="button";
    play.className="tilePlay";
    play.setAttribute("aria-label",`Écouter immédiatement le verset ${i+1}`);
    const art=surahData.images?.[i];
    if(art) {
      const img=document.createElement("img");
      img.className="tileArt"; img.src=art; img.alt=`Illustration du verset ${i+1}`;
      play.append(img);
    }
    const number=document.createElement("span"); number.className="num"; number.textContent=String(i+1);
    const ar=document.createElement("div"); ar.className="arabic"; ar.dir="rtl"; ar.lang="ar"; ar.textContent=v.ar;
    const phon=document.createElement("div"); phon.className="phon"; phon.textContent=v.phon;
    const fr=document.createElement("div"); fr.className="translation"; fr.textContent=v.fr;
    const text=document.createElement("div"); text.className="tileText"; text.append(number,ar,phon,fr);
    play.append(text);
    play.addEventListener("click",()=>startSequence([i],1));

    const selector=document.createElement("label");
    selector.className="verseSelector";
    selector.setAttribute("aria-label",`Sélectionner le verset ${i+1}`);
    const input=document.createElement("input");
    input.type="checkbox";
    input.checked=isSelected;
    input.setAttribute("aria-label",`Sélectionner le verset ${i+1}`);
    input.addEventListener("change",()=>toggleVerse(i,input.checked));
    selector.append(input);
    card.append(play,selector);
    grid.append(card);
  });
}
function toggleVerse(i, checked) {
  const ordered=[...selected].sort((a,b)=>a-b);
  if(checked) {
    if(selected.size===0) selected=new Set([i]);
    else if(selected.has(i)) return;
    else {
      const first=ordered[0], last=ordered[ordered.length-1];
      const lo=Math.min(first,i), hi=Math.max(last,i);
      selected=new Set(Array.from({length:hi-lo+1},(_,k)=>lo+k));
    }
  } else {
    if(!selected.has(i)) return;
    if(selected.size===1) selected.clear();
    else {
      const first=ordered[0], last=ordered[ordered.length-1];
      if(i===first) selected.delete(first);
      else if(i===last) selected.delete(last);
      else {
        setStatus("Pour conserver une plage continue, décochez une des deux bornes de la sélection.");
        renderVerses(); updateControls(); return;
      }
    }
  }
  renderVerses();
  updateControls();
  const result=[...selected].sort((a,b)=>a-b).map(n=>n+1);
  setStatus(selected.size
    ? `Sélection contiguë : versets ${result[0]} à ${result[result.length-1]} (${result.length} verset(s)).`
    : "Sélection vide.");
}
function audioURL(index) {
  const base=surahData.audio?.[reciter];
  if(!base) throw new Error(`Source audio absente pour ${RECITERS[reciter].name}.`);
  return `${base}${String(surah).padStart(3,"0")}${String(index+1).padStart(3,"0")}.mp3`;
}
function stopAudio() {
  playing=false; paused=false; if(timer) clearTimeout(timer); timer=null; updatePlaybackControls();
  audio.pause(); audio.removeAttribute("src"); audio.load();
  if(surahData) renderVerses();
}
function startSequence(items,repetitions) {
  stopAudio(); sequence=items.slice(); position=0; pass=1; repeatRun=repetitions; playing=true; paused=false; updatePlaybackControls(); playCurrent();
}
function playCurrent() {
  if(!playing) return;
  if(position>=sequence.length) {
    if(pass<repeatRun){pass++;position=0;}
    else {stopAudio();setStatus("Lecture terminée.");return;}
  }
  const i=sequence[position]; renderVerses();
  setStatus(`Sourate ${surah} · verset ${i+1} · répétition ${pass}/${repeatRun}`);
  try { audio.src=audioURL(i); audio.currentTime=0; audio.play().catch(()=>{stopAudio();setStatus("Lecture impossible. Vérifiez la connexion ou le téléchargement hors ligne.");}); }
  catch(e){stopAudio();setStatus(e.message);}
}
audio.addEventListener("ended",()=>{
  if(!playing)return; position++;
  timer=setTimeout(playCurrent,transitionMode==="pause"?1200:80);
});
audio.addEventListener("error",()=>{if(playing){stopAudio();setStatus("Une piste audio n’a pas pu être chargée.");}});
$("#surahSelect").addEventListener("change",e=>loadSurah(e.target.value).catch(e=>setStatus(e.message)));
$("#reciterSelect").addEventListener("change",e=>{reciter=e.target.value;stopAudio();setStatus(`Récitant : ${RECITERS[reciter].name}`);});
$("#playToggle").addEventListener("click",()=>{
  if(!playing){
    const items=selected.size?[...selected].sort((a,b)=>a-b):[...surahData.verses.keys()];
    startSequence(items,selected.size?repeatCount:1);
    return;
  }
  if(paused){
    paused=false;
    audio.play().then(updatePlaybackControls).catch(()=>{stopAudio();setStatus("Reprise impossible. Vérifiez la connexion.");});
    setStatus("Lecture reprise.");
  }else{
    audio.pause();paused=true;updatePlaybackControls();setStatus("Lecture en pause.");
  }
});
$("#stop").addEventListener("click",()=>{stopAudio();setStatus("Lecture arrêtée.");});
$("#clear").addEventListener("click",()=>{stopAudio();selected.clear();anchor=null;renderVerses();updateControls();setStatus("Sélection effacée.");});
// Compteur cyclique : 1, 2, …, 10, puis retour à 1.
$("#repeatButton").addEventListener("click",()=>{
  repeatCount = (repeatCount % 10) + 1;
  updateControls();
  setStatus(`Répétition réglée sur ${repeatCount} fois pour la sélection.`);
});
$("#transitionToggle").addEventListener("click",()=>{
  const menu=$("#transitionMenu"), open=menu.hidden;
  menu.hidden=!open;$("#transitionToggle").setAttribute("aria-expanded",String(open));
});
$("#transitionMenu").querySelectorAll("[data-transition]").forEach(button=>{
  button.setAttribute("aria-pressed",String(button.dataset.transition===transitionMode));
  button.addEventListener("click",()=>{
    transitionMode=button.dataset.transition;
    $("#transitionMenu").querySelectorAll("[data-transition]").forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
    $("#transitionMenu").hidden=true;$("#transitionToggle").setAttribute("aria-expanded","false");
    setStatus(transitionMode==="pause"?"Enchaînement avec pause sélectionné.":"Enchaînement fluide sélectionné.");
  });
});
document.addEventListener("click",event=>{
  if(!event.target.closest(".transition-wrap")){$("#transitionMenu").hidden=true;$("#transitionToggle").setAttribute("aria-expanded","false");}
});
function audioURLs() {
  const urls=[], prefix=String(surah).padStart(3,"0");
  for(const key of Object.keys(RECITERS)){
    const base=surahData.audio?.[key]; if(!base) continue;
    for(let v=1;v<=surahData.verses.length;v++) urls.push(`${base}${prefix}${String(v).padStart(3,"0")}.mp3`);
  }
  return urls;
}
function updateOfflineStatus(){ $("#offlineStatus").textContent=`Hors ligne : téléchargez les pistes de la sourate ${surah} sur cet appareil.`; }
async function registerSW(){
  if(!("serviceWorker" in navigator)||!window.isSecureContext){$("#offlineStatus").textContent="Le mode hors ligne nécessite GitHub Pages en HTTPS.";return;}
  try{await navigator.serviceWorker.register("./sw.js");await navigator.serviceWorker.ready;$("#offlineStatus").textContent="Moteur hors ligne prêt.";}
  catch(e){$("#offlineStatus").textContent=`Service hors ligne indisponible : ${e.message}`;}
}
$("#downloadOffline").addEventListener("click",async()=>{
  const button=$("#downloadOffline");button.disabled=true;
  try{
    const reg=await navigator.serviceWorker.ready, worker=navigator.serviceWorker.controller||reg.active;
    if(!worker)throw new Error("Rechargez la page pour activer le mode hors ligne.");
    const channel=new MessageChannel();
    channel.port1.onmessage=e=>{
      const d=e.data||{};
      if(d.type==="progress")$("#offlineStatus").textContent=`Sourate ${surah} : ${d.done}/${d.total} pistes téléchargées`;
      if(d.type==="complete"){ $("#offlineStatus").textContent=`Sourate ${surah} : téléchargement hors ligne terminé.`;button.disabled=false; }
      if(d.type==="error"){ $("#offlineStatus").textContent=`Téléchargement interrompu : ${d.message}`;button.disabled=false; }
    };
    worker.postMessage({type:"CACHE_SURAH",pageUrl:location.href,dataUrl:new URL(surahDataPath(),location.href).href,audioUrls:audioURLs()},[channel.port2]);
  }catch(e){$("#offlineStatus").textContent=e.message;button.disabled=false;}
});
function surahDataPath(){return catalogue.find(x=>x.number===surah).data;}
initCatalogue().catch(e=>setStatus(e.message));
registerSW();
