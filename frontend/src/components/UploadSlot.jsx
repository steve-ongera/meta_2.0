import { useEffect, useState } from 'react'

const isImage = (f) => !!f && (f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.svg'))

export default function UploadSlot({ tf, hint, file, onFile }) {
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = (f) => { if (isImage(f)) onFile(f) }

  return (
    <label className={`slot ${file ? 'filled' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
      <input type="file" accept="image/*,.svg,image/svg+xml" hidden onChange={(e) => pick(e.target.files[0])} />
      {preview ? <img src={preview} alt={`${tf} chart`} /> : <div className="slot-empty">Drop or click</div>}
      <div className="slot-label"><b>{tf}</b><span>{file ? file.name : hint}</span></div>
    </label>
  )
}