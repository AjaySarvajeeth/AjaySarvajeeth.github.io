export type Project = {
  slug: string
  title: string
  tagline: string
  summary: string
  impact: string[]
  stack: string[]
  caseStudy?: Array<{
    title: string
    body?: string
    bullets?: string[]
  }>
  links?: {
    github?: string
    demo?: string
    docs?: string
  }
  // Optional assets (put images into /public/projects/<slug>.png)
  image?: string
  // Headline metric shown as the card cover when there is no image or video
  highlight?: {
    value: string
    label: string
  }
  // Optional demo video: full version for the case study, short muted loop for the card
  video?: {
    src: string
    preview: string
    poster: string
  }
  // What the 3D hologram screen shows when there is no video: a 16:10 image or a pipeline diagram
  holo?: {
    image?: string
    pipeline?: string[]
  }
  // Interactive agent graph on the case study page. `log` is the trace printed when a step runs; the
  // visitor plays the human at the 'human' step (approve or reject). Scenarios swap trace lines.
  flow?: {
    lanes: Array<{
      title: string
      note?: string
      steps: Array<{
        label: string
        detail: string
        kind: 'user' | 'llm' | 'gate' | 'human' | 'tool' | 'report'
        log: string
      }>
    }>
    /** One-line plan shown when the run pauses for approval */
    plan: string
    /** Trace printed if the visitor rejects the plan */
    rejectLog: string[]
    scenarios: Array<{ label: string; logs?: Record<string, string[]> }>
  }
}

export const projects: Project[] = [
  {
    slug: 'azure-disk-resize-agent',
    title: 'Azure VM Disk Resize Agent',
    tagline: 'LangGraph-powered automation for safe, auditable VM disk resizing',
    summary:
      'Chat-driven agent that resizes Azure VM OS and data disks end to end. A deterministic LangGraph state machine (ask → confirm → execute) runs each step on Azure Functions with managed identities and audit logging; the LLM only extracts intent and phrases replies.',
    impact: ['Saved ~13 hours/week across ~70 resize requests', 'Explicit confirmation and an audit trail for every change'],
    stack: ['LangGraph', 'LangChain', 'FastAPI', 'Azure Functions', 'Managed Identity', 'Audit logging'],
    links: {
      github: 'https://github.com/AjaySarvajeeth/Azure-VM-Disk-Automation'
    },
    caseStudy: [
      {
        title: 'Problem',
        body:
          'Resizing OS/Data disks on Azure VMs is a multi-step operational workflow (deallocate, resize, expand partition, validate). Doing this manually is slow and error-prone.'
      },
      {
        title: 'Approach',
        bullets: [
          'Built a chat-first interface where a user can request: "Increase OS disk to 512GB on VM X in RG Y."',
          'Implemented a deterministic ASK -> CONFIRM -> EXECUTE state machine using LangGraph for orchestration.',
          'Used the LLM only for structured extraction and response phrasing; all control decisions remain in Python.'
        ]
      },
      {
        title: 'Architecture',
        bullets: [
          'UI: single-page client that posts /chat and polls for progress updates.',
          'API: FastAPI /chat endpoint that loads and persists session state.',
          'Execution: operational steps mapped to Azure Functions (vm_deallocate, disk_resize, fs_expand_ntfs, validate_disk).'
        ]
      },
      {
        title: 'Outcome',
        bullets: [
          'Step-by-step status updates during execution plus concise final summary.',
          'Designed for safe execution via explicit user confirmation before running steps.'
        ]
      }
    ],
    flow: {
      lanes: [
        {
          title: 'Understand',
          steps: [
            {
              label: 'Chat request',
              detail: '“Increase OS disk to 512GB on VM X in RG Y”',
              kind: 'user',
              log: 'POST /chat      "Increase OS disk to 512GB on VM X in RG Y"'
            },
            {
              label: 'Extract',
              detail: 'LLM turns the message into a structured request',
              kind: 'llm',
              log: 'llm.extract     vm=X  rg=Y  disk=os  size=512GB'
            },
            {
              label: 'ASK',
              detail: 'Python checks for missing details and asks before acting',
              kind: 'gate',
              log: 'graph.ask       all fields present → continue'
            }
          ]
        },
        {
          title: 'Approve',
          steps: [
            {
              label: 'CONFIRM',
              detail: 'Shows the plan; nothing runs without an explicit yes',
              kind: 'human',
              log: 'graph.confirm   plan shown → user: "yes"'
            }
          ]
        },
        {
          title: 'Execute',
          note: 'Azure Functions · managed identity',
          steps: [
            { label: 'vm_deallocate', detail: 'Stops the VM so the disk can change', kind: 'tool', log: 'fn.vm_deallocate   OK' },
            { label: 'disk_resize', detail: 'Grows the managed disk', kind: 'tool', log: 'fn.disk_resize     OK' },
            { label: 'fs_expand_ntfs', detail: 'Expands the partition in the guest', kind: 'tool', log: 'fn.fs_expand_ntfs  OK' },
            { label: 'validate_disk', detail: 'Confirms the new size from inside the VM', kind: 'tool', log: 'fn.validate_disk   OK  size=512GB' }
          ]
        },
        {
          title: 'Report',
          steps: [
            {
              label: 'Summary',
              detail: 'Step-by-step status, audit trail and an LLM-phrased summary',
              kind: 'report',
              log: 'audit.write     4/4 steps OK → summary sent'
            }
          ]
        }
      ],
      plan: 'deallocate VM X → resize OS disk to 512GB → expand NTFS partition → validate',
      rejectLog: ['graph.confirm   plan shown → user: "no"', 'graph.end       cancelled · 0 changes made · audit entry written'],
      scenarios: [
        { label: 'Resize OS disk to 512GB' },
        {
          label: 'Request with missing details',
          logs: {
            'Chat request': ['POST /chat      "Increase the OS disk on VM X"'],
            Extract: ['llm.extract     vm=X  rg=?  disk=os  size=?'],
            ASK: [
              'graph.ask       missing: resource group, size → asking the user',
              'user            "rg Y, make it 512GB"',
              'llm.extract     vm=X  rg=Y  disk=os  size=512GB',
              'graph.ask       all fields present → continue'
            ]
          }
        }
      ]
    },
    video: {
      src: '/projects/azure-disk-resize-agent.mp4',
      preview: '/projects/azure-disk-resize-agent-preview.mp4',
      poster: '/projects/azure-disk-resize-agent-poster.jpg'
    }
  },
  {
    slug: 'fraud-detection-xgboost',
    title: 'Credit Card Fraud Detection',
    tagline: 'Recall-first fraud detection with XGBoost, SHAP and a monitoring UI',
    summary:
      'Built and deployed a credit-card fraud detection system with XGBoost (and explored GNN-based detection), tuned for recall on heavily imbalanced data. A Streamlit app supports single and batch scoring with SHAP explanations.',
    impact: ['ROC-AUC ~0.87 with recall-first optimisation', 'SHAP explanations and an adjustable decision threshold'],
    stack: ['Python', 'XGBoost', 'SMOTE / ADASYN', 'SHAP', 'Streamlit'],
    links: {
      github: 'https://github.com/AjaySarvajeeth/CreditCard-FraudDetection'
    },
    caseStudy: [
      {
        title: 'Problem framing',
        body:
          'Binary classification for fraudulent transactions. Primary objective is recall (catch fraud), because false negatives are more costly than false positives.'
      },
      {
        title: 'Data & feature engineering',
        bullets: [
          'Validated schema, checked nulls/inconsistencies, and confirmed severe class imbalance.',
          'Used stratified splits to preserve fraud ratio.',
          'Applied imbalance handling with SMOTE and ADASYN to improve minority-class learning.',
          'Created derived features (age from DOB, time components) and used one-hot/label encoding depending on cardinality.'
        ]
      },
      {
        title: 'Modeling & evaluation',
        bullets: [
          'Compared Decision Tree (GridSearchCV), Random Forest (RandomizedSearchCV), and XGBoost.',
          'Evaluated with ROC-AUC, precision, recall, and F1 (avoided accuracy due to imbalance).',
          'Achieved ROC-AUC ~0.87 with recall-focused optimization.'
        ]
      },
      {
        title: 'Productionization',
        bullets: [
          'Packaged model + encoders + expected feature schema into a single artifact for consistent inference.',
          'Built Streamlit UI supporting single prediction and batch scoring.',
          'Added explainability using SHAP and an adjustable decision threshold for risk appetite.'
        ]
      }
    ],
    image: '/projects/fraud-detection-xgboost.png',
    holo: { image: '/projects/holo/fraud-detection-xgboost.jpg' }
  },
  {
    slug: 'offline-rag-llama',
    title: 'Offline RAG Chatbot (LLaMA)',
    tagline: 'Private document Q&A with local retrieval and citations',
    summary:
      'RAG chatbot that answers questions over process and policy documents (PDFs, tables and scanned images) entirely on local infrastructure, using FAISS retrieval and a local LLaMA model, with source and page citations.',
    impact: ['Private by default: no data leaves the machine', 'No per-token API spend'],
    stack: ['LLaMA', 'FAISS', 'Sentence Transformers', 'Tesseract OCR', 'Streamlit'],
    links: {
      github: 'https://github.com/AjaySarvajeeth/RAG-Chatbot-offline'
    },
    caseStudy: [
      {
        title: 'Problem',
        body:
          'Enable employees to query enterprise documents (PDFs, Word docs, tables, scanned images) and get grounded answers fully offline for data security.'
      },
      {
        title: 'Pipeline',
        bullets: [
          'Ingestion supports PDF/DOCX/CSV/JSON/TXT/HTML/Markdown from a local /data folder.',
          'Extracts text (PyMuPDF), tables (pdfplumber), and images (Tesseract OCR).',
          'Chunks documents with overlap for better retrieval granularity.',
          'Embeds chunks using all-MiniLM-L6-v2 and indexes in FAISS; stores metadata for citations.'
        ]
      },
      {
        title: 'Query flow',
        bullets: [
          'Embed the user query -> retrieve top-k relevant chunks from FAISS.',
          'Pass retrieved context into a local LLM (LLaMA) to generate a grounded answer.',
          'Streamlit UI shows chat history plus source document and page number.'
        ]
      },
      {
        title: 'Why offline',
        bullets: [
          'Keeps sensitive documents local (enterprise governance).',
          'Predictable cost profile (no per-token API spend).'
        ]
      }
    ],
    image: '/projects/offline-rag-llama.png',
    holo: {
      pipeline: ['PDFs · tables · scans', 'Tesseract OCR', 'Sentence Transformers', 'FAISS', 'Local LLaMA', 'Cited answer']
    }
  },
  {
    slug: 'bike-demand-linear-regression',
    title: 'Bike Demand Prediction',
    tagline: 'Interpretable forecasting with solid baselines',
    summary:
      'Performed EDA, cleaned data, handled outliers, did feature selection using VIF, and trained a linear regression model to predict bike demand.',
    impact: ['Achieved R² score of 0.77', 'Clear feature insights for demand drivers'],
    stack: ['Python', 'EDA', 'Linear Regression', 'VIF', 'Model Evaluation'],
    links: {
      github: 'https://github.com/AjaySarvajeeth/Bike-sharing-Linear-regression-'
    },
    highlight: { value: 'R² 0.77', label: 'linear regression · VIF feature selection' }
  }
]
