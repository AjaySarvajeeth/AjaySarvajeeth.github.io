export type Profile = {
  name: string
  shortName: string
  role: string
  location: string
  headline: string
  summary: string
  email: string
  links: {
    github: string
    linkedin: string
  }
  stats: Array<{
    label: string
    value: string
    note: string
  }>
  principles: Array<{
    title: string
    body: string
  }>
  experience: Array<{
    role: string
    company: string
    period: string
    current?: boolean
    highlights: string[]
    tags?: string[]
  }>
  education: Array<{
    degree: string
    school: string
    period: string
  }>
  certifications: Array<{
    name: string
    issuer: string
  }>
}

export const profile: Profile = {
  name: 'Ajay Sarvajeeth',
  shortName: 'Ajay',
  role: 'AI/ML Engineer',
  location: 'Bengaluru, India',
  headline:
    'Forward Deployed Engineer shipping production-grade agentic AI, LLM and ML systems for enterprise clients, from discovery and solution design to deployment on GCP, Azure and AWS.',
  summary:
    'I sit between the customer and the code: running discovery workshops, shaping the solution design, then building and deploying it. My focus is multi-agent orchestration (Google ADK, LangGraph), RAG over enterprise data, and tool and agent interoperability with MCP and A2A, kept reliable with evaluation, tracing, cost monitoring and human-in-the-loop controls.',
  email: 'sarvajeethreddy@gmail.com',
  links: {
    github: 'https://github.com/AjaySarvajeeth',
    linkedin: 'https://www.linkedin.com/in/ajaysarvajeeth/'
  },
  stats: [
    { label: 'Experience', value: '6+ yrs', note: 'IBM & Kyndryl, since 2020' },
    { label: 'Ops time saved', value: '13 h/wk', note: 'LangGraph disk-resize agent' },
    { label: 'SLA breaches', value: '−15%', note: 'Automated BI dashboards' }
  ],
  principles: [
    {
      title: 'Discovery first',
      body: 'Workshops, BRDs and solution designs before code, so the agent solves the problem the business actually has.'
    },
    {
      title: 'Measured, not vibes',
      body: 'LLM and agent evaluation, OpenTelemetry tracing, LangSmith and Langfuse, plus prompt versioning.'
    },
    {
      title: 'Safe by design',
      body: 'Policy-as-Code guardrails and human-in-the-loop approvals for every high-stakes action.'
    },
    {
      title: 'Cost-aware',
      body: 'Token and cost monitoring, and local or offline models when privacy or spend demands it.'
    }
  ],
  experience: [
    {
      role: 'AI/ML Engineer',
      company: 'Kyndryl',
      period: 'Nov 2024 – Present',
      current: true,
      highlights: [
        'Partnered with a global hospitality client in discovery workshops and contributed to the BRD, SAD and delivery plan for an agentic AI asset-enhancement solution.',
        'Built a multi-agent system with Google ADK and Gemini on Vertex AI Agent Engine for floor-plan analysis, room-mix optimisation and ROI evaluation, on Cloud Run, BigQuery, Cloud Storage and AlloyDB, with HITL approvals, OpenTelemetry tracing and token-usage tracking.',
        'Automated Azure VM disk resizing with a LangGraph workflow on Azure Functions (managed identities, audit logging), saving ~13 hours/week across 70 requests.',
        'Shipped an XGBoost fraud-detection system (also explored GNNs), a transformer-based category generator, an offline LLaMA RAG chatbot, and forecasting, anomaly-detection and text-classification use cases.'
      ],
      tags: ['Google ADK', 'Gemini', 'Vertex AI', 'LangGraph', 'Azure Functions', 'XGBoost', 'LLaMA']
    },
    {
      role: 'Data Analyst, BI',
      company: 'Kyndryl',
      period: 'Nov 2022 – Sep 2024',
      highlights: [
        'Built star/snowflake Power BI models with Row-Level Security and tuned report performance.',
        'Automated Backlog, SLA and Business-Time-Left dashboards, reducing SLA breaches by ~15%.',
        'Forecast issues with ARIMA and logistic regression; migrated Excel reporting to Power BI (+5% SLA performance).'
      ],
      tags: ['Power BI', 'ARIMA', 'Logistic regression', 'SQL']
    },
    {
      role: 'Problem Manager',
      company: 'Kyndryl',
      period: 'Feb 2022 – Oct 2022',
      highlights: [
        'Ran problem and incident management and stakeholder coordination, driving root-cause resolution and process improvements.'
      ]
    },
    {
      role: 'Change Manager',
      company: 'IBM & Kyndryl',
      period: 'Sep 2020 – Feb 2022',
      highlights: [
        'Led change management and CAB reviews to keep transitions smooth, compliant and well-communicated.'
      ]
    }
  ],
  education: [
    { degree: 'Post-Graduate, Data Science & AI', school: 'IIIT Bangalore', period: '2024 – 2025' },
    { degree: 'Master of Computer Applications', school: 'New Horizon College of Engineering', period: '2018 – 2020' },
    { degree: 'B.Sc. Computer Science', school: 'Vijaya College', period: '2014 – 2018' }
  ],
  certifications: [
    { name: 'FDE Specialization: Innovation at Scale – Agentic AI (L200)', issuer: 'Kyndryl' },
    { name: 'Professional Cloud Architect', issuer: 'Google Cloud' },
    { name: 'Power BI Data Analyst Associate', issuer: 'Microsoft' },
    { name: 'Cloud Practitioner', issuer: 'AWS' },
    { name: 'ITIL 4 Foundation', issuer: 'AXELOS / PeopleCert' }
  ]
}
