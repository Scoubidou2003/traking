# HexaTrace — nom, marque et identité

## Statut : nom de travail, **non validé juridiquement**

Le nom « HexaTrace » est utilisé comme nom de travail. Il est centralisé dans
`frontend/nextjs-starter-template/src/config/brand.ts` (nom, signature, contact)
et dans la variable `BRAND_NAME` du backend (e-mails). Le renommage du produit
se fait dans ces deux endroits, plus le logo (`src/components/brand/Logo.tsx`,
`public/icon.svg`) et le préfixe des numéros de suivi (paramètre par entreprise,
`HXT` par défaut).

## Vérifications réellement effectuées (2 novembre 2026)

| Vérification | Résultat | Limite |
|---|---|---|
| Recherche web « HexaTrace » | Aucune entreprise, aucun produit, aucune marque de ce nom trouvés | Moteur de recherche généraliste : n’a aucune valeur juridique |
| Recherche web marques INPI / EUIPO | Aucun résultat « Hexatrace » ; marque voisine **HEXATRONIC** (EUIPO n° 017595794, enregistrée en 2019) | Les bases officielles n’ont **pas** été interrogées directement |
| Noms voisins repérés | **H+Trace** (plateforme de monitoring logistique, Miami), **Hexalog** (logistique, Inde), **Hexaware** (ESN, offre transport et logistique) | Risque de confusion à apprécier par un conseil |
| DNS `hexatrace.com` | **Déjà enregistré** (serveurs DNS Cloudflare) | — |
| DNS `hexatrace.fr`, `.io`, `.cm` | Aucun serveur DNS déclaré | Ne prouve **pas** que le domaine est libre : à vérifier chez un registraire |

Sources consultées : [hexaware.com](https://hexaware.com/industries/transportation-and-logistics/),
[premieralts.com — H+Trace](https://www.premieralts.com/companies/h-trace),
[inc42.com — Hexalog](https://inc42.com/company/hexalog/),
[trademarkelite.com — HEXATRONIC](https://trademarkelite.com/europe/trademark/trademark-detail/017595794/HEXATRONIC),
[guide INPI de disponibilité](https://www.inpi.fr/sites/default/files/specimen_disponibilite_marques_0_0.pdf).

## Vérifications impossibles depuis l’environnement de développement

Elles restent **à faire avant tout dépôt ou communication publique** :

1. Base marques INPI : <https://data.inpi.fr/> (classes 9, 35, 38, 39 et 42).
2. EUIPO eSearch plus et TMview (Union européenne et offices nationaux).
3. OAPI (Organisation africaine de la propriété intellectuelle), compétente pour le Cameroun.
4. WIPO Global Brand Database (marques internationales).
5. Disponibilité réelle des domaines chez un registraire, et des comptes de réseaux sociaux.
6. Recherche d’antériorités par un conseil en propriété industrielle (similarité phonétique et visuelle, notamment avec H+Trace et Hexatronic).

## Noms alternatifs (au cas où HexaTrace serait indisponible)

Aucun n’a été vérifié. Ce sont des pistes à soumettre aux mêmes contrôles :

- **Traçelia** : évoque la trace, prononciation française naturelle.
- **Livrelis** : « livrer » et « lien », lisible en français comme en anglais.
- **Parcelio** : centré sur le colis, international.
- **Routaxe** : route et axe, image de réseau logistique.

## Identité visuelle

- **Logo** : un hexagone (un colis vu de dessus, une cellule de réseau) dont le
  contour intérieur se termine par un point localisé. Dessin original, sans
  reprise d’éléments de transporteurs existants.
- **Couleurs** : bleu encre `hsl(214 52% 18%)` pour la structure, un seul accent
  sarcelle `hsl(171 78% 36%)` pour « suivi / en mouvement ». Les couleurs de
  statut (succès, alerte, erreur, information) sont réservées au sens.
- **Typographie** : Inter ; chiffres et numéros de suivi en monospace tabulaire.
- **Modes clair et sombre**, choix mémorisé par l’utilisateur.
