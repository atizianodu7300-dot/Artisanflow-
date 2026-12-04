# ArtisanFlow

Logiciel de gestion pour artisans du bâtiment : devis, factures, clients et chantiers, depuis le téléphone.

## Ce que fait le logiciel

- **Comptes** : inscription avec le nom de l'entreprise (14 jours d'essai gratuit), connexion, mot de passe oublié
- **Fiche entreprise** : SIRET, adresse, assurance décennale, TVA ou franchise (art. 293 B du CGI), IBAN, délais
- **Accueil** : devis en attente, montant à encaisser, clients, chantiers en cours, alerte des factures en retard
- **Clients** : liste, recherche, fiche, suppression refusée si le client a des documents
- **Devis** : lignes (quantité, unité, prix HT, TVA 20 / 10 / 5,5 %), totaux automatiques, brouillon puis validation (verrouillé), accepté / refusé, PDF avec mentions obligatoires
- **Factures** : créées depuis un devis en un geste ou à partir de zéro, validation (SIRET obligatoire, plus modifiable ensuite), échéance, retard, relance par e-mail ou SMS (historique des relances), marquer payée, PDF avec pénalités de retard et indemnité de 40 €
- **Chantiers** : client, adresse, dates, statut (prévu, en cours, terminé, annulé)
- **Pages légales** : conditions d'utilisation et politique de confidentialité (`cgu.html`, `confidentialite.html`)
- **Icône d'application** pour l'ajouter à l'écran d'accueil de l'iPhone

## Comment c'est construit

- `index.html`, `style.css`, `app.js` : l'application web (mobile d'abord), sans étape de compilation
- `config.js` : adresse et clé publique du projet Supabase « Artisanflow »
- Base de données Supabase (région Europe) : chaque artisan ne voit que les données de son entreprise (règles RLS), numérotation continue DEV-année-0001 / FAC-année-0001, documents validés non modifiables

## Mise en ligne (GitHub Pages)

1. Dépôt GitHub > Settings > General : passer le dépôt en **Public** (GitHub Pages gratuit l'exige), ou prendre GitHub Pro.
2. Settings > Pages : Source **Deploy from a branch**, branche **main**, dossier **/ (root)**, Save.
3. L'adresse du site s'affiche après une ou deux minutes.
4. Supabase > Authentication > URL Configuration : mettre cette adresse dans **Site URL** et dans **Redirect URLs** (sinon les liens des e-mails de confirmation et de mot de passe ne ramènent pas au site).

## Reste à faire

- Compléter l'adresse de l'éditeur, le SIRET et l'hébergeur dans `cgu.html`, puis faire relire les pages légales
- Paiement des abonnements (par exemple Stripe) une fois le SIRET obtenu
- Assistant IA pour les devis (nécessite une clé d'API d'un service d'IA)
- Avoirs (annuler une facture validée)
