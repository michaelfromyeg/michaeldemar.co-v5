import type { Metadata } from 'next'
import DynamicResume from '@/components/resume'
import type { CvData, ResumeSelection } from '@/components/resume/types'
import { processResumeData } from '@/lib/utils'
import rawCvData from '@/data/cv.json'
import rawResumeData from '@/data/resume.json'

const { cv: cvData, resume: resumeData } = processResumeData(
  rawCvData,
  rawResumeData
)

export const metadata: Metadata = {
  title: 'Resume | Michael DeMarco',
  description: 'Work experience, projects, and education of Michael DeMarco.',
}

export default function ResumePage() {
  return (
    <section className="container mx-auto px-4 py-16 sm:px-6 lg:px-8">
      <DynamicResume
        cvData={cvData as CvData}
        resumeData={resumeData as ResumeSelection}
      />
    </section>
  )
}
