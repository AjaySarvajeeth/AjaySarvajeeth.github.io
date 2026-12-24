export type Profile = {
  name: string
  shortName: string
  role: string
  location: string
  headline: string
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
  certifications: string[]
}

export const profile: Profile = {
  name: 'Ajay Sarvajeeth',
  shortName: 'Ajay',
  role: 'AI/ML Engineer',
  location: 'India',
  headline:
    'I build ML & LLM systems end-to-end (data → model → deployment), with strong focus on reliability, observability, and cost.',
  email: 'sarvajeethreddy@gmail.com',
  links: {
    github: 'https://github.com/AjaySarvajeeth',
    linkedin: 'https://www.linkedin.com/in/ajaysarvajeeth/'
  },
  stats: [
    { label: 'Projects', value: '10+', note: 'Applied ML, LLM, and data products' },
    { label: 'Focus', value: 'Production-first', note: 'Reliability, observability, cost' },
    { label: 'Delivery', value: 'End-to-end', note: 'From data pipelines to deployment' }
  ],
  certifications: [
    'Google Cloud Certified Professional Cloud Architect',
    'Microsoft certified: Power BI Data Analyst Associate',
    'ITIL v4 Foundation',
    'AWS Certified Cloud Practitioner'
  ]
}
