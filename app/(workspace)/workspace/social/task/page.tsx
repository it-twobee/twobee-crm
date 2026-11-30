import { TaskWorkspace } from '@/components/tasks/pagine/TaskWorkspace'
import { BarraSocial } from '@/components/social/ped/BarraSocial'

export const revalidate = 0

export default function Page() {
  return (
    <>
      <BarraSocial base="/workspace" attiva="task" />
      <TaskWorkspace ambito="social" />
    </>
  )
}
