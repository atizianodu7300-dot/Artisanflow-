# ArtisanFlow

Logiciel de gestion pour artisans du bâtiment : devis, factures, clients, chantiers et assistant IA.

## Étape 1 : comptes artisans (fait)

- Création de compte avec le nom de l'entreprise (14 jours d'essai gratuit)
- Connexion, déconnexion, mot de passe oublié
- Fiche entreprise : SIRET, adresse, assurance décennale, TVA ou franchise (art. 293 B du CGI), IBAN, délais
- Accueil avec les chiffres clés (devis en attente, factures impayées, clients, chantiers en cours)

## Comment c'est construit

- `index.html`, `style.css`, `app.js` : l'application web (mobile d'abord), sans étape de compilation
- `config.js` : adresse et clé publique du projet Supabase « Artisanflow »
- Base de données Supabase (région Europe) : chaque artisan ne voit que les données de son entreprise (règles RLS), numérotation des devis et factures continue, documents émis non modifiables

## Prochaines étapes

1. Clients et devis (avec l'IA)
2. Factures conformes
3. Mise en ligne avec une vraie adresse web (puis régler l'adresse du site dans Supabase > Authentication > URL Configuration pour les e-mails de confirmation)
