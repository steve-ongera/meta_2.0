import { useEffect, useState } from 'react'

/** Temporary preview addresses for files picked in the upload slots (so a View button can show them). */
export default function usePreviews(files) {
  const [urls, setUrls] = useState({})
  useEffect(() => {
    const next = {}
    Object.entries(files).forEach(([tf, f]) => { if (f instanceof Blob) next[tf] = URL.createObjectURL(f) })
    setUrls(next)
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u))
  }, [files])
  return urls
}