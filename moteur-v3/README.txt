CORAN INTERACTIF — MOTEUR V3

Cette version est indépendante du moteur V2 et reste sur la branche prototype-v3-isolee.

Fonctions présentes :
- Chargement de l'index Ash-Shams et des 15 fiches JSON individuelles.
- Contrôle du nombre et de l'ordre des versets.
- Trois zones de largeur égale : illustration symbolique, apport pédagogique, texte.
- Structure pédagogique consultable séparément.
- Sélection contiguë des versets, sans trous et dans l'ordre.
- Deux récitateurs : Mahmoud Khalil Al-Husary et Mishary Rashid Al-Afasy.
- Lecture, pause/reprise, arrêt, répétition de la sélection de 1 à 10 cycles.
- Le compteur de répétitions augmente directement au toucher ; les commandes + et − permettent également de le régler.
- Affichage indépendant des états de validation renseignés dans chaque fiche.
- Interface et fiches mises en cache par le service worker après le premier chargement HTTPS.

Limites connues :
- Les illustrations intégrées sont des scènes SVG symboliques originales de conception, pas des enluminures finales ni des illustrations validées par verset.
- Le style et le panneau audio ont été retravaillés, mais cette livraison reste une étape de conception et doit encore être évaluée sur iPhone/Safari.
- Les fichiers audio sont servis à distance depuis EveryAyah ; ils ne sont pas inclus dans le cache hors ligne.
- Le téléchargement multiple dépend des autorisations du navigateur et peut être bloqué. Les liens individuels ouvrent le fichier audio distant.
- La phonétique et la traduction ne sont pas automatiquement complétées si elles sont absentes des fiches.
- Aucune validation religieuse, exégétique, de tajwid ou de fac-similé n'est déduite du simple fonctionnement technique.

Lancement :
Héberger le dossier moteur-v3 en HTTPS puis ouvrir index.html.
L'ouverture directe en file:// ne convient pas, car les fiches sont chargées par fetch().
