# État de l'art : ancrer le feedback ERC-8004 dans des preuves de paiement

*Recherche du 6 décembre 2026. Les statuts changent vite : à revérifier avant toute contribution.*

**Question posée.** Avant de lancer le « projet simple » (un avis ERC-8004 ne compte que s'il est lié à une vraie transaction entre l'évaluateur et l'agent, puis chacun pondère selon ses graines de confiance), qu'est-ce qui existe déjà ?

**Méthode.** Cinq recherches parallèles (spec ERC-8004, dépôt x402, brouillons IETF, ERC-8183, écosystème) → 71 éléments trouvés → 14 retenus et lus dans les sources primaires → chaque fiche relue par un vérificateur indépendant chargé de la contredire → un critique final a cherché les oublis. Toutes les fiches ont passé la vérification avec au plus des corrections mineures (dates, comptes, formulations), intégrées ci-dessous.

---

## 1. Verdict en une phrase

**Le projet simple, tel que formulé, est déjà largement couvert, mais par des morceaux dispersés, aucun n'étant adopté.** La mesure existe, la règle « payeur = évaluateur, bénéficiaire = agent » est écrite au moins quatre fois, et le chemin ERC-8183 a son propre ERC. **Ce qui manque vraiment :** une évaluation observateur-relative de référence (graines choisies par chacun) et une suite d'attaques reproductible, notamment contre les **paiements de lavage** par un groupe de faux comptes financés par un même tiers. Aucune des propositions ne traite ce cas.

---

## 2. Les chiffres clés

- **0,13 % à 0,15 %** des avis ERC-8004 sur Base sont précédés d'un paiement de l'évaluateur à l'agent (mesures mensuelles AgenticFinanceGraph, 14 oct. → 1ᵉʳ déc. 2026 : 728/514 096 puis 861/644 835).
- **≤ 0,6 %** des avis sur Base déclarent une preuve de paiement ; **≤ 5,1 %** viennent d'évaluateurs ayant *un* historique de paiement (Xiong et al., v3).
- **73,5 % / 59,2 % / 90,6 %** des évaluateurs sur Ethereum / BSC / Base présentent un comportement Sybil coordonné (même étude, heuristique du « premier financeur commun », non validée par des étiquettes).
- **94,85 %** du volume des jobs ERC-8183 terminés (contrat AgenticCommerceV3 sur Base) est auto-évalué par l'acheteur.

---

## 3. Ce que dit ERC-8004 lui-même

- Statut : **Draft** (repassé de Review à Draft en janvier 2026 ; une PR vise le statut Final).
- Le fichier de feedback hors chaîne **peut** contenir `proofOfPayment {fromAddress, toAddress, chainId, txHash}`, « utilisable pour x402 ». **Rien ne le vérifie** : ni que le payeur est l'évaluateur, ni que le bénéficiaire est l'agent, ni l'ordre dans le temps.
- Historique important : les versions précédentes exigeaient une **autorisation signée par l'agent** (`feedbackAuth`) avant tout avis. Elle a été **supprimée** en janvier 2026 (PR #1458). Depuis, n'importe qui peut noter n'importe quel agent, sauf son propriétaire ou un opérateur approuvé (contournable avec un autre portefeuille).
- Les auteurs ont **délibérément refusé** d'exiger une preuve de paiement (paiements hors chaîne, gratuits ou groupés ; pas de couplage à un protocole de paiement).
- `getSummary` **exige** une liste d'évaluateurs de confiance : la spec est observateur-relative par construction, mais ne dit pas comment choisir ni pondérer ces évaluateurs.

**Conséquence :** inutile de proposer un changement d'ERC-8004. Tout se joue côté lecteur, hors chaîne.

---

## 4. Les propositions existantes, par degré de recouvrement

| Proposition | Statut | Ce qu'elle couvre de notre projet | Recouvrement |
|---|---|---|---|
| [**erc-8004-contracts #99**](https://github.com/erc-8004/erc-8004-contracts/issues/99) : ancrer le feedback dans une preuve de paiement vérifiable, + schéma Predge `x402-grounded-feedback-v0` | Issue ouverte, ~127 commentaires, active (déc. 2026). **Aucune réponse des mainteneurs.** | La convention (payeur = évaluateur, bénéficiaire = agent, paiement avant avis), un vocabulaire « tag = méthode, poids = politique du consommateur », des vecteurs de test, et la mesure (via AFG). | **Élevé** |
| [**AgenticFinanceGraph**](https://github.com/AgenticFinanceGraph/agentic-finance-graph-spec) : mesures mensuelles sur Base | Actif, données CC BY 4.0, 5 campagnes | Notre livrable « mesure », avec une règle plus stricte, reproductible. Ils **demandent une seconde mesure indépendante**. | **Élevé** (mesure) |
| [**Xiong et al. 2026**](https://arxiv.org/abs/2606.26028) : étude empirique d'ERC-8004 | Préprint arXiv v3, non évalué par les pairs | Première mesure, définition du test idéal au niveau de la paire (non calculé), recommandation R4 = le cœur de notre convention. | **Élevé** (mesure) |
| [**x402 PR #1024**](https://github.com/x402-foundation/x402/pull/1024) : extension `reputation` | PR ouverte depuis janv. 2026, non approuvée | Vérification payeur = évaluateur, bénéficiaire = `agentWallet`, marqueur `tag2 = "x402"`, + preuve de livraison signée par l'agent. Règles normatives seulement pour le facilitateur. | **Élevé** (partie x402) |
| [**ERC-8505**](https://github.com/ethereum/ERCs/pull/2185) Evaluated Work Records | Draft, PR ouverte, revue éditeur en cours | Tout le chemin ERC-8183 / séquestre : liaison avis ↔ job réglé, exclusion de l'auto-traitement, lecteur de référence, vecteurs « doit échouer ». **Ne lie pas l'auteur de l'avis au payeur.** | **Élevé** (partie 8183) |
| [**x402 PR #2803**](https://github.com/x402-foundation/x402/pull/2803) : feedback adossé à un paiement (FeedbackGateway, tickets à usage unique) | PR ouverte, jamais relue, inactive depuis juillet | Application **on-chain** de la règle pour les nouveaux avis passant par la passerelle. Rien sur l'existant ni sur le lavage. | Moyen-élevé |
| [**ERC-8478**](https://github.com/ethereum/ERCs/blob/master/ERCS/erc-8478.md) : vérification du bénéficiaire x402 pour agents ERC-8004 | Draft, fusionné le 27/11/2026 | La moitié « bénéficiaire = agent », avec des résultats typés. Montre qu'un test naïf `payTo == agentWallet` ne lie que ~0,1 % des vendeurs. | Moyen |
| x402 **reçus de livraison** ([#4392](https://github.com/x402-foundation/x402/issues/4392), [#2833](https://github.com/x402-foundation/x402/issues/2833), PR #3783) | Issues/PR ouvertes, aucun mainteneur engagé, **12 formats concurrents** | La couche de preuve (reçu signé avec payeur, bénéficiaire, tx). #2833 a un score par nombre de payeurs distincts. | Moyen |
| x402 [**Offer and Receipt**](https://github.com/x402-foundation/x402/blob/main/specs/extensions/extension-offer-and-receipt.md) (+ v2, PR #3827) | Extension **fusionnée** ; v2 en PR | Le reçu signé par le serveur, « preuve vérifiable d'interactions commerciales pour les systèmes de réputation ». Le reçu par défaut n'a ni bénéficiaire ni montant. | Moyen |
| TraceRank (arXiv:2510.27554) et Veylux (erc-8004-contracts #92) | Préprint sans évaluation ; issue peu active | Propagation de confiance à partir de graines sur les paiements. **Graines globales**, pas choisies par chaque lecteur. | Moyen |
| [**1F916**](https://datatracker.ietf.org/doc/html/draft-maintainer-1f916-agent-record-01) Agent Record | Internet-Draft individuel -01, non adopté | Même esprit (pas de score global, faits transactionnels), mais aucune liaison aux paiements ni à ERC-8004. | Faible |
| x402 PR #3291 *resolution lineage* | PR ouverte | Autre couche (corrections de résolutions). Utile seulement comme modèle pour les avis dont le paiement est contesté. | Faible |

**Repérés par le critique final, non lus en profondeur :**
- **ERC-8458** Agent Income Statements (Draft, fusionné le 1ᵉʳ déc. 2026) : index prouvable de qui a payé le portefeuille d'un agent. Même famille : ERC-8466 (historique de crédit), ERC-8461 (défauts), avec la règle « un enregistrement ne compte que pour un lecteur qui fait confiance à l'auteur ».
- **x402 extension `reviews`** ([#3641](https://github.com/x402-foundation/x402/issues/3641), PR #3656) : la réponse de paiement propose des liens vers des fournisseurs d'avis « adossés au paiement ». Non lié à ERC-8004.
- **Étude Joya-Biswas** ([dépôt](https://github.com/Joya-Biswas/erc8004-reputation-study)) : un attaquant peut rendre `getSummary` illisible (dépassement de gaz) pour ~0,35 $. **Conséquence pour nous : l'évaluation par graines doit tourner hors chaîne, à partir des logs.**

---

## 5. Ce qui n'est couvert par personne

1. **Évaluation observateur-relative de référence.** Partout, la pondération est renvoyée à « la politique du consommateur », sans algorithme, sans API, sans implémentation.
2. **Suite d'attaques reproductible.** En particulier :
   - **paiements de lavage** : un portefeuille finance N faux évaluateurs qui paient l'agent puis le notent. Reconnu dans #99 et #1024 (« ~1 $ de micropaiements achète 20 avis valides »), jamais traité ;
   - **auto-évaluation par un portefeuille tiers** du propriétaire ;
   - **anneau d'agents** qui s'embauchent mutuellement.
3. **Mesure multi-chaînes.** AFG ne couvre que Base ; personne ne mesure Ethereum ni BSC avec la règle stricte.
4. **Règle unifiée côté lecteur pour x402 et ERC-8183.** ERC-8505 couvre 8183 sans lier l'auteur au payeur ; #1024 couvre x402 mais seulement côté facilitateur.

---

## 6. Recommandation : contribuer plutôt que créer

Ne pas écrire une nouvelle convention ni un 13ᵉ format de reçu. Le projet simple devient **trois contributions ciblées** :

1. **La suite d'attaques**, publiée sous forme de vecteurs « doit échouer / doit être signalé » dans les formats existants :
   - vecteurs pour [ERC-8505](https://github.com/ethereum/ERCs/pull/2185) (l'auteur demande du CC0, et la revue éditeur vient de signaler que les règles de pondération doivent être rendues testables : **fenêtre d'opportunité**) ;
   - fixtures pour [#1024](https://github.com/x402-foundation/x402/pull/1024) et le schéma de [#99](https://github.com/erc-8004/erc-8004-contracts/issues/99).
2. **Un évaluateur de référence par graines**, proposé dans #99 comme annexe « politique du consommateur » (ce qui respecte la règle « tag = méthode, poids = politique ») : graines choisies par le lecteur, propagation sur le graphe payeur → agent, décote pour premier financeur commun. Calcul hors chaîne. TraceRank peut servir de point de comparaison.
3. **Une seconde mesure indépendante**, que AFG demande explicitement : même règle, étendue à Ethereum et BSC, avec un rail `erc8183_job_completed`, et la part d'avis dont le fichier référence réellement la transaction.

**Premier pas concret :** lire en entier le fil [#99](https://github.com/erc-8004/erc-8004-contracts/issues/99) (c'est là que se trouve la communauté active) et y poster une proposition courte pour les points 1 et 2.

**Point d'attention :** aucune de ces propositions n'a d'engagement des mainteneurs d'ERC-8004 ou de x402. Le risque est de contribuer à un fil qui n'aboutit pas. ERC-8505 (numéroté, en revue éditeur) est le véhicule le plus avancé.
