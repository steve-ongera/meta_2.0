import { useEffect, useState } from 'react'

export default function UploadSlot({ tf, hint, file, onFile }) {
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = (f) => { if (f && f.type.startsWith('image/')) onFile(f) }

  return (
    <label className={`slot ${file ? 'filled' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files[0])} />
      {preview ? <img src={preview} alt={`${tf} screenshot`} /> : <div className="slot-empty">Drop or click</div>}
      <div className="slot-label"><b>{tf}</b><span>{file ? file.name : hint}</span></div>
    </label>
  )
}
