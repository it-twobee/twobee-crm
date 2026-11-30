import { TaskAdmin } from '@/components/tasks/pagine/TaskAdmin'
import { BarraSocial } from '@/components/social/ped/BarraSocial'

export const revalidate = 0

export default function Page() {
  return (
    <>
      <BarraSocial base="" attiva="task" />
      <TaskAdmin ambito="social" />
    </>
  )
}
