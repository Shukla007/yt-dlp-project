import React, { useState, useEffect, useRef } from 'react'

export default function App() {
  const [url, setUrl] = useState('')
  const [format, setFormat] = useState('best')
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [downloadLogs, setDownloadLogs] = useState([])
  const [showLogs, setShowLogs] = useState(false)
  const [currentDownloadId, setCurrentDownloadId] = useState(null)
  const [preview, setPreview] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [playlistInfo, setPlaylistInfo] = useState(null)
  const [loadingPlaylist, setLoadingPlaylist] = useState(false)
  const logsEndRef = useRef(null)
  const lastUrlRef = useRef('')
  const previewCacheRef = useRef(null)
  const playlistCacheRef = useRef(null)

  useEffect(() => {
    if (logsEndRef.current && showLogs) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [downloadLogs, showLogs])

  useEffect(() => {
    const fetchPreview = async () => {
      if (!url || url === lastUrlRef.current) return
      
      lastUrlRef.current = url
      
      if (previewCacheRef.current?.url === url) {
        setPreview(previewCacheRef.current)
        return
      }

      if (playlistCacheRef.current?.url === url) {
        setPlaylistInfo(playlistCacheRef.current)
        return
      }

      const isPlaylist = url.includes('youtube.com') && (url.includes('playlist') || url.includes('list='))
      
      if (isPlaylist) {
        setLoadingPlaylist(true)
        setPlaylistInfo(null)
        try {
          const res = await fetch('http://localhost:5000/playlist-info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
          })
          const data = await res.json()
          setPlaylistInfo(data)
          playlistCacheRef.current = { url, ...data }
        } catch {
          setPlaylistInfo(null)
        } finally {
          setLoadingPlaylist(false)
        }
      } else {
        setLoadingPreview(true)
        setPreview(null)
        try {
          const res = await fetch('http://localhost:5000/video-info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
          })
          const data = await res.json()
          setPreview(data)
          previewCacheRef.current = { url, ...data }
        } catch {
          setPreview(null)
        } finally {
          setLoadingPreview(false)
        }
      }
    }

    const timeoutId = setTimeout(fetchPreview, 800)
    return () => clearTimeout(timeoutId)
  }, [url])

  const handleStopDownload = async () => {
    if (currentDownloadId) {
      try {
        await fetch('http://localhost:5000/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ downloadId: currentDownloadId })
        })
        setDownloadLogs(prev => [...prev, ' Download cancelled by user'])
        setDownloading(false)
        setProgress(0)
        setCurrentDownloadId(null)
      } catch (err) {
        setError('Failed to cancel download: ' + err.message)
      }
    }
  }

  const handleDownload = async () => {
    if (!url) return setError('Please enter a URL')
    setError('')
    setDownloading(true)
    setProgress(0)
    setDownloadLogs([])
    setShowLogs(true)

    const downloadId = `dl-${Date.now()}`
    setCurrentDownloadId(downloadId)
    const isPlaylist = url.includes('youtube.com') && (url.includes('playlist') || url.includes('list='))

    try {
      const response = await fetch('http://localhost:5000/download-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, format, downloadPlaylist: isPlaylist, downloadId })
      })

      const reader = response.body.getReader()
      const decoder = new TextDecoder()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split('\n')

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6))

              if (data.type === 'log') {
                setDownloadLogs(prev => [...prev, data.message])
              } else if (data.type === 'progress') {
                setProgress(Math.round(data.percent))
              } else if (data.type === 'complete') {
                const fileUrl = data.file
                const fileResponse = await fetch(`http://localhost:5000${fileUrl}`)

                if (!fileResponse.ok) throw new Error('Failed to fetch file')

                const contentLength = fileResponse.headers.get('Content-Length')
                const total = parseInt(contentLength, 10)
                const fileReader = fileResponse.body.getReader()
                const chunks = []
                let received = 0

                while (true) {
                  const { done, value } = await fileReader.read()
                  if (done) break
                  chunks.push(value)
                  received += value.length
                  if (total) {
                    setProgress(Math.round((received / total) * 100))
                  }
                }

                const blob = new Blob(chunks)
                const blobUrl = URL.createObjectURL(blob)
                let filename = 'download'
                const pathParts = fileUrl.split('/')
                if (pathParts.length > 0) {
                  filename = decodeURIComponent(pathParts[pathParts.length - 1])
                }

                const a = document.createElement('a')
                a.href = blobUrl
                a.download = filename
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
                URL.revokeObjectURL(blobUrl)

                setProgress(100)
                setDownloadLogs(prev => [...prev, ' File downloaded successfully!'])
              } else if (data.type === 'error') {
                throw new Error(data.error)
              }
            } catch {
              // Ignore parse errors
            }
          }
        }
      }

      setCurrentDownloadId(null)
    } catch (err) {
      setError(err.message || 'Download failed')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      width: '100%',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem 1rem'
    }}>
      <div style={{ width: '100%', maxWidth: '42rem', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 1rem',
            backgroundColor: 'rgba(255, 255, 255, 0.2)',
            backdropFilter: 'blur(10px)',
            borderRadius: '9999px',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            marginBottom: '1rem'
          }}>
            <span style={{ fontSize: '0.875rem', fontWeight: 'bold', color: 'white' }}>✨ FREE FOREVER</span>
          </div>
          <h1 style={{
            fontSize: 'clamp(2.5rem, 5vw, 3.5rem)',
            fontWeight: '800',
            color: 'white',
            marginBottom: '1rem',
            filter: 'drop-shadow(0 4px 6px rgba(0, 0, 0, 0.1))'
          }}>
            💎 Video Downloader
          </h1>
          <p style={{
            color: 'white',
            fontSize: 'clamp(1rem, 2vw, 1.25rem)',
            maxWidth: '42rem',
            margin: '0 auto',
            padding: '0 1rem',
            fontWeight: '500',
            filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.1))'
          }}>
            Download videos & playlists from YouTube, Instagram, Twitter, TikTok and more
          </p>
        </div>
        <div style={{
          backgroundColor: 'white',
          borderRadius: '1.5rem',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          padding: '2.5rem',
          width: '100%'
        }}>
          <form style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label htmlFor="url" style={{ fontSize: '1rem', fontWeight: '600', display: 'block', marginBottom: '0.25rem', color: '#374151' }}>
                🎥 Video or Playlist URL
              </label>
              <input
                id="url"
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && url && !downloading) {
                    handleDownload()
                  }
                }}
                disabled={downloading}
                placeholder="Paste video or playlist URL here..."
                style={{
                  height: '3.5rem',
                  fontSize: '1rem',
                  width: '100%',
                  borderRadius: '0.75rem',
                  border: '2px solid #e5e7eb',
                  padding: '0 1rem',
                  outline: 'none',
                  transition: 'all 0.2s',
                  backgroundColor: downloading ? '#f9fafb' : 'white'
                }}
                onFocus={(e) => e.target.style.borderColor = '#8b5cf6'}
                onBlur={(e) => e.target.style.borderColor = '#e5e7eb'}
              />
            </div>

            {/* Preview Panel for Single Video */}
            {loadingPreview && (
              <div style={{
                padding: '1rem',
                backgroundColor: '#f9fafb',
                border: '1px solid #e5e7eb',
                borderRadius: '0.75rem'
              }}>
                <div style={{ textAlign: 'center', color: '#6b7280' }}>⏳ Loading video info...</div>
              </div>
            )}

            {preview && !playlistInfo && (
              <div style={{
                border: '1px solid #e5e7eb',
                borderRadius: '0.75rem',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
                boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
              }}>
                {preview.thumbnail && (
                  <img
                    src={preview.thumbnail}
                    alt="Video thumbnail"
                    style={{
                      width: '100%',
                      height: 'auto',
                      maxHeight: '300px',
                      objectFit: 'cover'
                    }}
                  />
                )}
                <div style={{ padding: '1rem' }}>
                  <h3 style={{
                    fontSize: '1.125rem',
                    fontWeight: '600',
                    color: '#111827',
                    marginBottom: '0.5rem'
                  }}>
                    {preview.title || 'Video'}
                  </h3>
                  {preview.duration && (
                    <p style={{
                      fontSize: '0.875rem',
                      color: '#6b7280',
                      marginBottom: '0.25rem'
                    }}>
                      ⏱️ Duration: {preview.duration}
                    </p>
                  )}
                  {preview.uploader && (
                    <p style={{
                      fontSize: '0.875rem',
                      color: '#6b7280'
                    }}>
                      👤 Uploader: {preview.uploader}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Preview Panel for Playlist */}
            {loadingPlaylist && (
              <div style={{
                padding: '1rem',
                backgroundColor: '#f9fafb',
                border: '1px solid #e5e7eb',
                borderRadius: '0.75rem'
              }}>
                <div style={{ textAlign: 'center', color: '#6b7280' }}>⏳ Loading playlist info...</div>
              </div>
            )}

            {playlistInfo && (
              <div style={{
                border: '2px solid #8b5cf6',
                borderRadius: '0.75rem',
                overflow: 'hidden',
                backgroundColor: '#faf5ff',
                boxShadow: '0 4px 6px rgba(139, 92, 246, 0.1)'
              }}>
                <div style={{
                  padding: '1rem',
                  background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
                  color: 'white'
                }}>
                  <h3 style={{
                    fontSize: '1.125rem',
                    fontWeight: '700',
                    marginBottom: '0.5rem'
                  }}>
                    📋 Playlist Detected
                  </h3>
                  <p style={{ fontSize: '0.875rem', opacity: 0.95 }}>
                    {playlistInfo.title || 'Untitled Playlist'}
                  </p>
                </div>
                <div style={{ padding: '1rem' }}>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.75rem'
                  }}>
                    <span style={{
                      fontSize: '0.875rem',
                      fontWeight: '600',
                      color: '#6b7280'
                    }}>
                      Total Videos:
                    </span>
                    <span style={{
                      fontSize: '1.25rem',
                      fontWeight: '700',
                      color: '#8b5cf6'
                    }}>
                      {playlistInfo.videoCount || 0}
                    </span>
                  </div>
                  {playlistInfo.uploader && (
                    <p style={{
                      fontSize: '0.875rem',
                      color: '#6b7280',
                      marginBottom: '0.5rem'
                    }}>
                      👤 Creator: {playlistInfo.uploader}
                    </p>
                  )}
                  <div style={{
                    marginTop: '0.75rem',
                    padding: '0.75rem',
                    backgroundColor: '#ede9fe',
                    borderRadius: '0.5rem',
                    border: '1px solid #c4b5fd'
                  }}>
                    <p style={{
                      fontSize: '0.75rem',
                      color: '#6b21a8',
                      fontWeight: '500'
                    }}>
                      ℹ️ All {playlistInfo.videoCount} videos will be downloaded
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label htmlFor="quality" style={{ fontSize: '1rem', fontWeight: '600', display: 'block', marginBottom: '0.25rem', color: '#374151' }}>
                ⚙️ Quality Settings
              </label>
              <select
                id="quality"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                disabled={downloading}
                style={{
                  height: '3.5rem',
                  fontSize: '1rem',
                  width: '100%',
                  borderRadius: '0.75rem',
                  border: '2px solid #e5e7eb',
                  padding: '0 1rem',
                  outline: 'none',
                  backgroundColor: downloading ? '#f9fafb' : 'white',
                  cursor: 'pointer'
                }}
                onFocus={(e) => e.target.style.borderColor = '#8b5cf6'}
                onBlur={(e) => e.target.style.borderColor = '#e5e7eb'}
              >
                <option value="best">🏆 Best Quality Available</option>
                <option value="bestvideo[height<=720]+bestaudio/best">📺 720p HD</option>
                <option value="bestvideo[height<=1080]+bestaudio/best">🎬 1080p Full HD</option>
                <option value="bestaudio">🎵 Audio Only (MP3)</option>
              </select>
            </div>
            {error && (
              <div style={{
                marginTop: '0.5rem',
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '0.75rem',
                fontSize: '0.875rem',
                color: '#dc2626'
              }}>
                ❌ {error}
              </div>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading || !url}
              style={{
                width: '100%',
                height: '3.5rem',
                fontSize: 'clamp(1rem, 2vw, 1.125rem)',
                fontWeight: 'bold',
                background: downloading || !url ? '#d1d5db' : 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
                color: 'white',
                borderRadius: '0.75rem',
                border: 'none',
                cursor: downloading || !url ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                opacity: downloading || !url ? 0.6 : 1
              }}
              onMouseEnter={(e) => !downloading && url && (e.target.style.transform = 'translateY(-2px)')}
              onMouseLeave={(e) => e.target.style.transform = 'translateY(0)'}
            >
              {downloading ? '⬇️ DOWNLOADING...' : '🚀 START DOWNLOAD'}
            </button>
            {downloading && (
              <button
                type="button"
                onClick={handleStopDownload}
                style={{
                  width: '100%',
                  marginTop: '1rem',
                  height: '3rem',
                  background: '#dc2626',
                  color: 'white',
                  fontWeight: 'bold',
                  borderRadius: '0.75rem',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => e.target.style.background = '#b91c1c'}
                onMouseLeave={(e) => e.target.style.background = '#dc2626'}
              >
                🛑 STOP DOWNLOAD
              </button>
            )}
            {downloading && (
              <div style={{ marginTop: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600', color: '#374151' }}>Downloading...</span>
                  <span style={{ fontSize: '1.125rem', fontWeight: 'bold', color: '#8b5cf6' }}>{progress}%</span>
                </div>
                <div style={{ height: '0.75rem', backgroundColor: '#e5e7eb', borderRadius: '9999px', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      background: 'linear-gradient(90deg, #8b5cf6 0%, #ec4899 100%)',
                      transition: 'width 0.3s',
                      width: `${progress}%`
                    }}
                  />
                </div>
              </div>
            )}
            {showLogs && downloadLogs.length > 0 && (
              <div style={{ marginTop: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h3 style={{ fontSize: '0.875rem', fontWeight: '600' }}>📋 Download Logs</h3>
                  <button
                    type="button"
                    onClick={() => setShowLogs(false)}
                    style={{
                      color: '#6b7280',
                      fontSize: '0.75rem',
                      padding: '0.25rem 0.5rem',
                      borderRadius: '0.25rem',
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer'
                    }}
                    onMouseEnter={(e) => e.target.style.color = '#111827'}
                    onMouseLeave={(e) => e.target.style.color = '#6b7280'}
                  >
                    ✕ Close
                  </button>
                </div>
                <div style={{
                  maxHeight: '16rem',
                  overflowY: 'auto',
                  borderRadius: '0.75rem',
                  padding: '1rem',
                  fontFamily: 'monospace',
                  fontSize: 'clamp(0.75rem, 1.5vw, 0.875rem)',
                  backgroundColor: 'rgba(0, 0, 0, 0.9)'
                }}>
                  {downloadLogs.map((log, index) => (
                    <div key={index} style={{ color: '#4ade80', marginBottom: '0.25rem' }}>{log}</div>
                  ))}
                  <div ref={logsEndRef} />
                </div>
              </div>
            )}
            <div style={{ marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid #e5e7eb' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#374151' }}>
                  <span style={{ fontSize: '1.5rem' }}>⚡</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600' }}>Lightning Fast</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#374151' }}>
                  <span style={{ fontSize: '1.5rem' }}>🔒</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600' }}>Secure & Private</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#374151' }}>
                  <span style={{ fontSize: '1.5rem' }}>🌐</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600' }}>All Platforms</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#374151' }}>
                  <span style={{ fontSize: '1.5rem' }}>🎯</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600' }}>HD Quality</span>
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
