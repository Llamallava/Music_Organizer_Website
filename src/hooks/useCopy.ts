import { useToast } from '../components/ui/toast'

/** Copies text and confirms with a toast; if the browser refuses, shows the text instead. */
export function useCopy() {
  const toast = useToast()
  return async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast({ message: `${label} copied.`, tone: 'success' })
    } catch {
      toast({ message: `Couldn't copy automatically. Your ${label.toLowerCase()} is ${text}.`, tone: 'error' })
    }
  }
}
