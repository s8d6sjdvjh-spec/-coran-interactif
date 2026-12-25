const $ = (s) => document.querySelector(s);
const RECITERS = {
  husary: { name: "Mahmoud Khalil Al-Husary" },
  alafasy: { name: "Mishary Rashid Al-Afasy" }
};
let catalogue = [], surah = null, surahData = null;
let selected = new Set(), anchor = null, reciter = "husary";
let repeatCount = 1, repeatRun = 1, sequence = [], position = 0, pass = 1;
let playing = false, timer = null;
const audio = $("#audio");

function setStatus(s) { $("#status").textContent = s; }
function updateControls() {
  $("#repeatButton").textContent = `Répéter ×${repeatCount}`;
  $("#repeatButton").setAttribute("aria-label", `Répéter la sélection ${repeatCount} fois. Touchez pour passer à ${repeatCount >= 10 ? 1 : repeatCount + 1} fois.`);
  const ordered = [...selected].sort((a,b)=>a-b).map(i=>i+1);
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
    const card=document.createElement("button");
    card.type="button"; card.className="tile";
    const isSelected = selected.has(i);
    if(isSelected) card.classList.add("selected");
    if(playing && sequence[position]===i) card.classList.add("active");
    card.setAttribute("aria-pressed", String(isSelected));
    card.setAttribute("aria-label", `Verset ${i+1}${isSelected ? ", sélectionné" : ", non sélectionné"}. Toucher pour ${isSelected ? "désélectionner" : "sélectionner"}.`);
    const art=surahData.images?.[i];
    if(art) {
      const img=document.createElement("img");
      img.className="tileArt"; img.src=art; img.alt=`Illustration du verset ${i+1}`;
      card.append(img);
    }
    const selector=document.createElement("span");
    selector.className="verseSelector";
    selector.setAttribute("aria-hidden","true");
    selector.textContent=isSelected ? "✓" : "";
    const number=document.createElement("span"); number.className="num"; number.textContent=String(i+1);
    const ar=document.createElement("div"); ar.className="arabic"; ar.dir="rtl"; ar.lang="ar"; ar.textContent=v.ar;
    const phon=document.createElement("div"); phon.className="phon"; phon.textContent=v.phon;
    const fr=document.createElement("div"); fr.className="translation"; fr.textContent=v.fr;
    const text=document.createElement("div"); text.className="tileText"; text.append(number,ar,phon,fr);
    card.append(selector,text); card.addEventListener("click",()=>toggleVerse(i)); grid.append(card);
  });
}
function toggleVerse(i) {
  if (playing) stopAudio();

  // INVARIANT : selected représente toujours un intervalle entier [a,b].
  // Aucun verset situé entre les deux bornes ne peut être absent.
  if (selected.size === 0) {
    selected = new Set([i]);
  } else {
    const ordered = [...selected].sort((a, b) => a - b);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];

    if (i < first) {
      // Toucher avant la borne de début étend la plage jusqu'à i.
      selected = new Set(Array.from({ length: last - i + 1 }, (_, k) => i + k));
    } else if (i > last) {
      // Toucher après la borne de fin étend la plage jusqu'à i.
      selected = new Set(Array.from({ length: i - first + 1 }, (_, k) => first + k));
    } else if (i === first && first === last) {
      selected.clear();
    } else if (i === first) {
      // Désélectionner la borne de début la fait avancer d'un verset.
      selected.delete(first);
    } else if (i === last) {
      // Désélectionner la borne de fin la fait reculer d'un verset.
      selected.delete(last);
    } else {
      // Un verset intérieur ne peut pas être retiré isolément :
      // il devient l'unique verset sélectionné, sans créer de trou.
      selected = new Set([i]);
    }
  }

  renderVerses();
  updateControls();
  const ordered = [...selected].sort((a, b) => a - b).map(n => n + 1);
  setStatus(selected.size
    ? `Sélection contiguë : versets ${ordered[0]} à ${ordered[ordered.length - 1]} (${selected.size} verset(s)).`
    : "Sélection vide.");
}
function audioURL(index) {
  const base=surahData.audio?.[reciter];
  if(!base) throw new Error(`Source audio absente pour ${RECITERS[reciter].name}.`);
  return `${base}${String(surah).padStart(3,"0")}${String(index+1).padStart(3,"0")}.mp3`;
}
function stopAudio() {
  playing=false; if(timer) clearTimeout(timer); timer=null;
  audio.pause(); audio.removeAttribute("src"); audio.load();
  if(surahData) renderVerses();
}
function startSequence(items,repetitions) {
  stopAudio(); sequence=items.slice(); position=0; pass=1; repeatRun=repetitions; playing=true; playCurrent();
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
  timer=setTimeout(playCurrent,$("#transitionMode").value==="pause"?1200:80);
});
audio.addEventListener("error",()=>{if(playing){stopAudio();setStatus("Une piste audio n’a pas pu être chargée.");}});
$("#surahSelect").addEventListener("change",e=>loadSurah(e.target.value).catch(e=>setStatus(e.message)));
$("#reciterSelect").addEventListener("change",e=>{reciter=e.target.value;stopAudio();setStatus(`Récitant : ${RECITERS[reciter].name}`);});
$("#playAll").addEventListener("click",()=>startSequence([...surahData.verses.keys()],1));
$("#playSelected").addEventListener("click",()=>{
  if(!selected.size){setStatus("Sélectionnez d’abord un ou plusieurs versets.");return;}
  startSequence([...selected].sort((a,b)=>a-b),repeatCount);
});
$("#stop").addEventListener("click",()=>{stopAudio();setStatus("Lecture arrêtée.");});
$("#clear").addEventListener("click",()=>{stopAudio();selected.clear();anchor=null;renderVerses();updateControls();setStatus("Sélection effacée.");});
// Compteur cyclique : 1, 2, …, 10, puis retour à 1.
$("#repeatButton").addEventListener("click",()=>{
  repeatCount = (repeatCount % 10) + 1;
  updateControls();
  setStatus(`Répétition réglée sur ${repeatCount} fois pour la sélection.`);
});
$("#transitionMode").addEventListener("change",e=>setStatus(e.target.value==="pause"?"Pause pédagogique : 1,2 seconde entre les versets.":"Mode fluide : enchaînement rapide des pistes."));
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
