// Copied from serbenda/bsketch (js/templates.js, commit 00dba50) by scripts/update-sketch.mjs. Do not edit here.
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. bsketch-7f3a9c2e
// Diagrams to start from. Each is written as text (an indented list or Mermaid) and drawn by textdiagram.js, so it
// stays small, editable and in the interface's language. `direction` overrides the text's own when given.

export const TEMPLATES = {
  flowchart: {
    name: { en: 'Flowchart', es: 'Diagrama de flujo', fr: 'Organigramme', pt: 'Fluxograma', de: 'Flussdiagramm', it: 'Diagramma di flusso', zh: '流程图', ja: 'フローチャート' },
    text: {
      en: 'graph TD\n  A([Start]) --> B[Receive the request]\n  B --> C{Is it complete?}\n  C -->|Yes| D[Process it]\n  C -->|No| E[Ask for what is missing]\n  E --> B\n  D --> F([End])',
      es: 'graph TD\n  A([Inicio]) --> B[Recibir la solicitud]\n  B --> C{¿Está completa?}\n  C -->|Sí| D[Tramitarla]\n  C -->|No| E[Pedir lo que falta]\n  E --> B\n  D --> F([Fin])',
      fr: 'graph TD\n  A([Début]) --> B[Recevoir la demande]\n  B --> C{Est-elle complète ?}\n  C -->|Oui| D[La traiter]\n  C -->|Non| E[Demander ce qui manque]\n  E --> B\n  D --> F([Fin])',
      pt: 'graph TD\n  A([Início]) --> B[Receber o pedido]\n  B --> C{Está completo?}\n  C -->|Sim| D[Tratá-lo]\n  C -->|Não| E[Pedir o que falta]\n  E --> B\n  D --> F([Fim])',
      de: 'graph TD\n  A([Start]) --> B[Anfrage erhalten]\n  B --> C{Ist sie vollständig?}\n  C -->|Ja| D[Bearbeiten]\n  C -->|Nein| E[Fehlendes anfordern]\n  E --> B\n  D --> F([Ende])',
      it: 'graph TD\n  A([Inizio]) --> B[Ricevere la richiesta]\n  B --> C{È completa?}\n  C -->|Sì| D[Elaborarla]\n  C -->|No| E[Chiedere ciò che manca]\n  E --> B\n  D --> F([Fine])',
      zh: 'graph TD\n  A([开始]) --> B[接收请求]\n  B --> C{是否完整？}\n  C -->|是| D[处理请求]\n  C -->|否| E[索取缺少的内容]\n  E --> B\n  D --> F([结束])',
      ja: 'graph TD\n  A([開始]) --> B[依頼を受け付ける]\n  B --> C{すべて揃っている？}\n  C -->|はい| D[処理する]\n  C -->|いいえ| E[不足分を依頼する]\n  E --> B\n  D --> F([終了])',
    },
  },
  decision: {
    name: { en: 'Decision', es: 'Decisión', fr: 'Décision', pt: 'Decisão', de: 'Entscheidung', it: 'Decisione', zh: '决策', ja: '意思決定' },
    text: {
      en: 'graph LR\n  Q{Which option?} -->|A| A[Option A]\n  Q -->|B| B[Option B]\n  Q -->|C| C[Option C]\n  A --> R([Decide])\n  B --> R\n  C --> R',
      es: 'graph LR\n  Q{¿Qué opción?} -->|A| A[Opción A]\n  Q -->|B| B[Opción B]\n  Q -->|C| C[Opción C]\n  A --> R([Decidir])\n  B --> R\n  C --> R',
      fr: 'graph LR\n  Q{Quelle option ?} -->|A| A[Option A]\n  Q -->|B| B[Option B]\n  Q -->|C| C[Option C]\n  A --> R([Décider])\n  B --> R\n  C --> R',
      pt: 'graph LR\n  Q{Que opção?} -->|A| A[Opção A]\n  Q -->|B| B[Opção B]\n  Q -->|C| C[Opção C]\n  A --> R([Decidir])\n  B --> R\n  C --> R',
      de: 'graph LR\n  Q{Welche Option?} -->|A| A[Option A]\n  Q -->|B| B[Option B]\n  Q -->|C| C[Option C]\n  A --> R([Entscheiden])\n  B --> R\n  C --> R',
      it: 'graph LR\n  Q{Quale opzione?} -->|A| A[Opzione A]\n  Q -->|B| B[Opzione B]\n  Q -->|C| C[Opzione C]\n  A --> R([Decidere])\n  B --> R\n  C --> R',
      zh: 'graph LR\n  Q{选哪个方案？} -->|A| A[方案 A]\n  Q -->|B| B[方案 B]\n  Q -->|C| C[方案 C]\n  A --> R([做出决定])\n  B --> R\n  C --> R',
      ja: 'graph LR\n  Q{どの案にする？} -->|A| A[案 A]\n  Q -->|B| B[案 B]\n  Q -->|C| C[案 C]\n  A --> R([決定])\n  B --> R\n  C --> R',
    },
  },
  architecture: {
    name: { en: 'Architecture', es: 'Arquitectura', fr: 'Architecture', pt: 'Arquitetura', de: 'Architektur', it: 'Architettura', zh: '架构', ja: 'アーキテクチャ' },
    text: {
      en: 'graph LR\n  U([User]) --> W[Web app]\n  W --> API[API]\n  API --> DB[(Database)]\n  API --> Q[Queue]\n  Q --> J[Worker]\n  subgraph Server [Server]\n    API\n    DB\n    Q\n    J\n  end',
      es: 'graph LR\n  U([Usuario]) --> W[Aplicación web]\n  W --> API[API]\n  API --> DB[(Base de datos)]\n  API --> Q[Cola]\n  Q --> J[Proceso]\n  subgraph Server [Servidor]\n    API\n    DB\n    Q\n    J\n  end',
      fr: 'graph LR\n  U([Utilisateur]) --> W[Application web]\n  W --> API[API]\n  API --> DB[(Base de données)]\n  API --> Q[File]\n  Q --> J[Tâche]\n  subgraph Server [Serveur]\n    API\n    DB\n    Q\n    J\n  end',
      pt: 'graph LR\n  U([Utilizador]) --> W[Aplicação web]\n  W --> API[API]\n  API --> DB[(Base de dados)]\n  API --> Q[Fila]\n  Q --> J[Processo]\n  subgraph Server [Servidor]\n    API\n    DB\n    Q\n    J\n  end',
      de: 'graph LR\n  U([Benutzer]) --> W[Web-App]\n  W --> API[API]\n  API --> DB[(Datenbank)]\n  API --> Q[Warteschlange]\n  Q --> J[Worker]\n  subgraph Server [Server]\n    API\n    DB\n    Q\n    J\n  end',
      it: 'graph LR\n  U([Utente]) --> W[Applicazione web]\n  W --> API[API]\n  API --> DB[(Database)]\n  API --> Q[Coda]\n  Q --> J[Worker]\n  subgraph Server [Server]\n    API\n    DB\n    Q\n    J\n  end',
      zh: 'graph LR\n  U([用户]) --> W[Web 应用]\n  W --> API[API]\n  API --> DB[(数据库)]\n  API --> Q[队列]\n  Q --> J[工作进程]\n  subgraph Server [服务器]\n    API\n    DB\n    Q\n    J\n  end',
      ja: 'graph LR\n  U([ユーザー]) --> W[Web アプリ]\n  W --> API[API]\n  API --> DB[(データベース)]\n  API --> Q[キュー]\n  Q --> J[ワーカー]\n  subgraph Server [サーバー]\n    API\n    DB\n    Q\n    J\n  end',
    },
  },
  mindmap: {
    name: { en: 'Mind map', es: 'Mapa mental', fr: 'Carte mentale', pt: 'Mapa mental', de: 'Mindmap', it: 'Mappa mentale', zh: '思维导图', ja: 'マインドマップ' },
    direction: 'LR',
    text: {
      en: 'Project\n  Goals\n    Why\n    For whom\n  Tasks\n    Design\n    Build\n    Test\n  Risks\n  Dates',
      es: 'Proyecto\n  Objetivos\n    Por qué\n    Para quién\n  Tareas\n    Diseño\n    Desarrollo\n    Pruebas\n  Riesgos\n  Fechas',
      fr: 'Projet\n  Objectifs\n    Pourquoi\n    Pour qui\n  Tâches\n    Conception\n    Développement\n    Tests\n  Risques\n  Dates',
      pt: 'Projeto\n  Objetivos\n    Porquê\n    Para quem\n  Tarefas\n    Design\n    Desenvolvimento\n    Testes\n  Riscos\n  Datas',
      de: 'Projekt\n  Ziele\n    Warum\n    Für wen\n  Aufgaben\n    Design\n    Entwicklung\n    Test\n  Risiken\n  Termine',
      it: 'Progetto\n  Obiettivi\n    Perché\n    Per chi\n  Attività\n    Design\n    Sviluppo\n    Test\n  Rischi\n  Date',
      zh: '项目\n  目标\n    为什么\n    为谁\n  任务\n    设计\n    开发\n    测试\n  风险\n  日期',
      ja: 'プロジェクト\n  目標\n    理由\n    対象者\n  タスク\n    設計\n    構築\n    テスト\n  リスク\n  日程',
    },
  },
  orgchart: {
    name: { en: 'Org chart', es: 'Organigrama', fr: 'Organigramme hiérarchique', pt: 'Organograma', de: 'Organigramm', it: 'Organigramma', zh: '组织结构图', ja: '組織図' },
    direction: 'TD',
    text: {
      en: 'Director\n  Product\n    Design\n    Research\n  Engineering\n    Web\n    Mobile\n  Operations',
      es: 'Dirección\n  Producto\n    Diseño\n    Investigación\n  Ingeniería\n    Web\n    Móvil\n  Operaciones',
      fr: 'Direction\n  Produit\n    Design\n    Recherche\n  Ingénierie\n    Web\n    Mobile\n  Opérations',
      pt: 'Direção\n  Produto\n    Design\n    Investigação\n  Engenharia\n    Web\n    Móvel\n  Operações',
      de: 'Geschäftsführung\n  Produkt\n    Design\n    Forschung\n  Entwicklung\n    Web\n    Mobil\n  Betrieb',
      it: 'Direzione\n  Prodotto\n    Design\n    Ricerca\n  Ingegneria\n    Web\n    Mobile\n  Operazioni',
      zh: '总监\n  产品\n    设计\n    研究\n  工程\n    Web\n    移动端\n  运营',
      ja: 'ディレクター\n  プロダクト\n    デザイン\n    リサーチ\n  エンジニアリング\n    Web\n    モバイル\n  オペレーション',
    },
  },
};

// A template's name and text in a language (English when it has no translation).
export function template(id, lang = 'en') {
  const t = Object.hasOwn(TEMPLATES, id) ? TEMPLATES[id] : null;
  if (!t) return null;
  const pick = (m) => (Object.hasOwn(m, lang) ? m[lang] : m.en);
  return { id, name: pick(t.name), text: pick(t.text), direction: t.direction };
}
