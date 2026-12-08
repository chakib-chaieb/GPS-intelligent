# GPS Intelligent

Application web de navigation inspirée des GPS modernes : calcul d'itinéraire, signalement d'incidents sur la carte et assistant intégré qui répond aux questions sur le trajet. Aucune clé API n'est nécessaire.

## Fonctionnalités
- Carte interactive (thème sombre) avec géolocalisation du navigateur, ou saisie / clic sur la carte si la position est refusée.
- Recherche de départ et de destination avec suggestions d'adresses.
- Itinéraire avec distance, durée estimée et état de la route, et proposition d'un itinéraire alternatif.
- Signalement d'incidents en cliquant sur la carte, avec liste d'alertes et compteur.
- Assistant « AI Navigator » : réponses locales à des questions sur l'itinéraire (fonctionne hors service externe).

## Technologies
HTML, CSS, JavaScript (sans framework), Leaflet, Leaflet Routing Machine, tuiles OpenStreetMap / CARTO, géocodage Nominatim.

## Structure
```
index.html   interface (panneau latéral, carte, assistant)
app.js       carte, géolocalisation, itinéraires, incidents, assistant
style.css    thème sombre
```

## Lancer le projet
Ouvrir `index.html` dans un navigateur (connexion internet requise pour la carte, les adresses et les itinéraires). La géolocalisation fonctionne mieux via un serveur local, par exemple `python -m http.server`.

## Auteur
Chakib Chaieb
