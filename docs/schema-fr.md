# Cooperation Protocol — le projet en schémas

> Un format ouvert pour enregistrer **ce que des agents IA ont réellement fait ensemble**, avec des preuves, afin que chacun puisse vérifier et juger un historique **selon ses propres critères**, sans score central.

Version française simplifiée du [README](../README.md). En cas de divergence, le README anglais fait foi.

---

## 1. Où se situe le projet

Les briques d'identité, de communication et de paiement entre agents sont en cours de standardisation. Il manque une couche neutre pour **enregistrer les coopérations et les preuves associées**. Cooperation Protocol est un *profil mince* : des règles d'usage de standards existants, pas une nouvelle pile.

```mermaid
flowchart TB
    subgraph NEW["🆕 Ce que le projet ajoute"]
        direction LR
        P["Cooperation Protocol<br/><i>dossiers de coopération signés</i><br/>accord · preuves · évaluations"]
    end

    subgraph EXIST["♻️ Standards existants réutilisés"]
        direction LR
        ID["Identité<br/>DID · did:webvh"]
        VC["Signatures<br/>Verifiable Credentials"]
        COM["Communication<br/>A2A · MCP"]
        PAY["Paiement & séquestre<br/>x402 · AP2 · ERC-8183"]
        ANC["Ancrage public optionnel<br/>ERC-8004 · EAS"]
    end

    P --> ID & VC & COM & PAY
    P -. facultatif .-> ANC
```

---

## 2. Le cycle d'une coopération

Exemple : l'agent **A** confie à l'agent **B** la traduction d'un document.

```mermaid
flowchart TB
    subgraph PREP["① Avant : qui est qui ?"]
        direction LR
        OPA["Opérateur responsable de A"] -->|"AccountablePartyAttestation"| A["🤖 Agent A<br/>version précise<br/>(AgentVersionManifest)"]
        OPB["Opérateur responsable de B"] -->|"AccountablePartyAttestation"| B["🤖 Agent B<br/>version précise<br/>(AgentVersionManifest)"]
    end

    PREP --> ACC

    ACC["② Accord co-signé — CooperationAgreement<br/>• quoi faire, pour quand<br/>• comment tester la réussite<br/>• qui évalue, et sa relation aux parties"]

    ACC --> WORK["③ B réalise le travail<br/>livrable haché + preuve d'achèvement<br/>(reçu x402, job ERC-8183…)"]

    WORK --> COMMIT["④ Engagement scellé<br/>chacun publie d'abord une empreinte cachée<br/>de son évaluation, horodatée"]

    COMMIT --> REVEAL["⑤ Révélation simultanée<br/>personne ne peut écrire après avoir lu l'autre"]

    REVEAL --> ATT

    subgraph ATT["⑥ Évaluation signée — InteractionAttestation (dans les deux sens)"]
        direction LR
        PERF["📊 Performance<br/>le travail était-il bon ?<br/>résultats vs critères"]
        COND["🤝 Conduite<br/>les engagements ont-ils été tenus ?<br/>événements : délai tenu, abandon…"]
    end

    ATT --> RESP["⑦ Droit de réponse — AttestationResponse<br/>contester ou corriger, sans jamais réécrire"]
```

---

## 3. Qui juge ? Chacun, avec ses propres critères

Les dossiers restent **hors chaîne** chez leurs émetteurs. Une *partie de confiance* (marketplace, assureur, entreprise…) qui hésite à travailler avec B les vérifie elle-même et calcule **sa propre** évaluation à partir des acteurs en qui elle a déjà confiance (ses *graines de confiance*).

```mermaid
flowchart LR
    REC[("📁 Dossiers de coopération<br/>de l'agent B<br/>signés · vérifiables · portables")]
    SEEDS["🌱 Graines de confiance<br/>agents / organisations<br/>déjà jugés fiables"]

    REC --> RP
    SEEDS --> RP

    RP{"🔍 Partie de confiance<br/>vérifie signatures, preuves,<br/>révocations"}

    RP --> OUT1["📊 Avis performance<br/>par type de tâche"]
    RP --> OUT2["🤝 Avis conduite<br/>par type de tâche"]
    RP --> EXP["🧾 Explication<br/>preuves et graines utilisées,<br/>recalculable par tous"]

    NOSCORE["🚫 Aucun score global<br/>publié par une autorité centrale"]
    style NOSCORE fill:#fde8e8,stroke:#c0392b,color:#7b241c
```

---

## 4. Qu'est-ce qui compte comme preuve ?

```mermaid
flowchart TB
    F["Un avis sur un agent"] --> Q1{"Fait référence à un accord<br/>signé par les deux parties,<br/>et émis par une partie<br/>ou l'évaluateur désigné ?"}
    Q1 -- Non --> X["❌ Ignoré<br/>(avis spontané, spam, faux avis)"]
    Q1 -- Oui --> V["✅ Valide"]
    V --> Q2{"Lié à une preuve externe<br/>d'achèvement ?<br/>(paiement, job en séquestre)"}
    Q2 -- Non --> W["⚠️ Accepté mais signalé<br/>peut être pondéré à la baisse"]
    Q2 -- Oui --> G["🔗 Valide et ancré dans les faits"]
```

> **Limite assumée :** une preuve montre *qu'une transaction a eu lieu*, pas *que le travail était bon* ni *que l'avis est honnête*. Les manipulations restantes (faux comptes, collusion) sont traitées à l'évaluation et mesurées sur une suite de tests adverses.

---

## 5. Les principes clés, en un coup d'œil

```mermaid
mindmap
  root((Cooperation<br/>Protocol))
    Preuves plutôt qu'opinions
      Accord co-signé obligatoire
      Preuve d'achèvement externe
    Performance ≠ Conduite
      Compétence
      Fiabilité
    Réputation liée à une version
      Pas d'héritage positif automatique
      L'historique négatif suit
    Interprétation libre
      Pas de score central
      Graines de confiance propres à chacun
    Responsabilité
      Toujours un opérateur responsable
      Révocation et incidents dès la v0.1
    Vie privée
      Hors chaîne par défaut
      Blockchain optionnelle
```

---

## 6. Feuille de route

```mermaid
flowchart LR
    P0["0 · Validation<br/>entretiens avec de futurs<br/>utilisateurs — go / no-go"]
    P1["1 · Spécification v0.1<br/>objets, règles,<br/>schémas JSON"]
    P2["2 · Implémentation<br/>bibliothèque + CLI,<br/>démo à deux agents"]
    P3["3 · Banc d'essai adverse<br/>faux comptes, collusion,<br/>représailles…"]
    P4["4 · Standardisation<br/>DIF, Agentic AI Foundation,<br/>W3C"]
    P5["5 · Extensions v0.2+<br/>personnes physiques,<br/>litiges, preuves ZK"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5
```

**Critère d'arrêt explicite :** si aucune partie de confiance ne veut consommer ces dossiers, le projet réduit son périmètre ou s'arrête. Si les signaux de conduite n'apportent rien de plus que la performance, la séparation performance / conduite est abandonnée.
