export type SkillGroup = {
  id: string
  name: string
  /** Accent used for this group's cluster in the 3D galaxy and its chips */
  color: string
  blurb: string
  items: string[]
}

export const skillGroups: SkillGroup[] = [
  {
    id: 'agents',
    name: 'Agentic AI',
    color: '#22d3ee',
    blurb: 'Multi-agent systems that plan, call tools and hand off safely.',
    items: [
      'Google ADK',
      'LangGraph',
      'LangChain',
      'Multi-agent orchestration',
      'Tool calling',
      'MCP',
      'A2A protocol',
      'Human-in-the-loop'
    ]
  },
  {
    id: 'genai',
    name: 'GenAI & RAG',
    color: '#a78bfa',
    blurb: 'Grounded LLM apps over enterprise knowledge.',
    items: ['Gemini', 'LLaMA', 'RAG', 'Vector databases', 'Embeddings', 'Prompt engineering', 'Context & memory']
  },
  {
    id: 'llmops',
    name: 'LLMOps',
    color: '#f0abfc',
    blurb: 'Evaluation, tracing and cost control for agents in production.',
    items: [
      'Agent evaluation',
      'OpenTelemetry',
      'LangSmith',
      'Langfuse',
      'Token & cost monitoring',
      'Prompt versioning',
      'Policy-as-Code'
    ]
  },
  {
    id: 'ml',
    name: 'Machine learning',
    color: '#34d399',
    blurb: 'The ML and deep-learning foundations underneath it all.',
    items: ['Supervised', 'Unsupervised', 'Time-series', 'NLP', 'Transformers', 'Neural networks', 'XGBoost']
  },
  {
    id: 'cloud',
    name: 'Cloud',
    color: '#38bdf8',
    blurb: 'Shipping on all three hyperscalers.',
    items: [
      'Vertex AI',
      'Agent Engine',
      'Cloud Run',
      'BigQuery',
      'AlloyDB',
      'Azure AI Foundry',
      'Azure Functions',
      'Databricks',
      'SageMaker',
      'AWS Lambda',
      'Microsoft Fabric'
    ]
  },
  {
    id: 'eng',
    name: 'Engineering & data',
    color: '#818cf8',
    blurb: 'The plumbing that makes models useful.',
    items: ['Python', 'SQL', 'FastAPI', 'Pydantic', 'Docker', 'CI/CD', 'Spark', 'Power BI']
  }
]
