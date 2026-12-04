# ArtisanFlow

Logiciel de gestion pour artisans du bâtiment : devis, factures, clients, chantiers et assistant IA.

## Étape 1 : comptes artisans (fait)

- Création de compte avec le nom de l'entreprise (14 jours d'essai gratuit)
- Connexion, déconnexion, mot de passe oublié
- Fiche entreprise : SIRET, adresse, assurance décennale, TVA ou franchise (art. 293 B du CGI), IBAN, délais
- Accueil avec les chiffres clés (devis en attente, factures impayées, clients, chantiers en cours)

## Étape 2 : clients et devis (fait)

- Clients : liste, recherche, ajout, modification, suppression (refusée si le client a des devis)
- Devis : lignes avec quantité, unité, prix HT et TVA (20 %, 10 %, 5,5 %), calcul automatique des totaux
- Brouillon modifiable, puis validation : le devis n'est plus modifiable (numéro DEV-année-0001)
- Suivi : envoyé, accepté, refusé ; filtres par statut
- PDF du devis avec les mentions obligatoires (SIRET, validité, TVA ou art. 293 B, assurance décennale, bon pour accord)
- Auto-entrepreneur sans TVA : la TVA disparaît des devis

## Comment c'est construit

- `index.html`, `style.css`, `app.js` : l'application web (mobile d'abord), sans étape de compilation
- `config.js` : adresse et clé publique du projet Supabase « Artisanflow »
- Base de données Supabase (région Europe) : chaque artisan ne voit que les données de son entreprise (règles RLS), numérotation des devis et factures continue, documents émis non modifiables

## Prochaines étapes

1. Devis avec l'IA (nécessite une clé d'API pour l'IA)
2. Factures conformes
3. Mise en ligne avec une vraie adresse web (puis régler l'adresse du site dans Supabase > Authentication > URL Configuration pour les e-mails de confirmation)
