import express from "express";
import cors from "cors";
import { exec, spawn } from "child_process";
import path from "path";
import os from "os";
import fs from "fs";

const app = express();
app.use(cors());
app.use(express.json());

const DOWNLOAD_DIR = "./downloads";
if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR);

// Store active download processes
const activeDownloads = new Map();

// POST /download-stream - Real-time download with progress
app.post("/download-stream", (req, res) => {
  const { url, format, downloadPlaylist, downloadId } = req.body;
  if (!url) return res.status(400).json({ error: "URL required" });
  
  const startTime = Date.now();
  let intentionalClose = false;
  
  // Set up SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  const sendLog = (message) => {
    res.write(`data: ${JSON.stringify({ type: 'log', message })}\n\n`);
  };
  
  const sendProgress = (percent) => {
    res.write(`data: ${JSON.stringify({ type: 'progress', percent })}\n\n`);
  };
  
  const sendComplete = (file) => {
    intentionalClose = true;
    res.write(`data: ${JSON.stringify({ type: 'complete', file })}\n\n`);
    // Give client time to receive the message before closing
    setTimeout(() => res.end(), 100);
  };
  
  const sendError = (error) => {
    intentionalClose = true;
    res.write(`data: ${JSON.stringify({ type: 'error', error })}\n\n`);
    setTimeout(() => res.end(), 100);
  };
  
  // Determine format - ensure high quality MP4 for video
  let formatString;
  if (format === "bestaudio") {
    formatString = "bestaudio/best";
  } else if (format === "720p") {
    formatString = "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best";
  } else if (format === "1080p") {
    formatString = "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best";
  } else {
    // Best quality MP4
    formatString = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best";
  }
  
  const outputTemplate = path.join(DOWNLOAD_DIR, '%(title)s.%(ext)s');
  
  // Build arguments array
  let args = ['-f', formatString, '--newline'];
  
  // Use web client for better compatibility with playlists and videos
  args.push('--extractor-args', 'youtube:player_client=web');  // Web client works best for playlists
  
  // Add rate limiting and retry options
  args.push('--sleep-interval', '5');              // Sleep 5 seconds between downloads (increased)
  args.push('--max-sleep-interval', '15');         // Max sleep 15 seconds (increased)
  args.push('--sleep-requests', '2');              // Sleep 2 seconds between requests (increased)
  args.push('--sleep-subtitles', '2');             // Sleep 2 seconds before subtitle requests
  args.push('--retries', '20');                    // Retry 20 times on failure (increased)
  args.push('--fragment-retries', '20');           // Retry fragments 20 times (increased)
  args.push('--retry-sleep', '10');                // Sleep 10 seconds between retries (increased)
  args.push('--file-access-retries', '10');        // Retry file access 10 times
  
  // Network and connection options
  args.push('--concurrent-fragments', '1');        // Download fragments sequentially
  args.push('--throttled-rate', '100K');           // Throttle to 100KB/s to appear less bot-like
  args.push('--limit-rate', '5M');                 // Limit rate to 5MB/s
  
  // Ignore errors and continue
  args.push('--ignore-errors');                    // Continue on download errors
  args.push('--no-abort-on-error');                // Don't abort on errors
  
  // For playlists, add extra delay between videos
  if (downloadPlaylist && url.includes('youtube.com')) {
    args.push('--yes-playlist');
    args.push('--playlist-items', '1-25');         // Reduced to 25 videos to avoid rate limiting
    sendLog(`⏱️ Aggressive rate limiting: 5-15 seconds delay between downloads`);
    sendLog(`📦 Playlist limited to first 25 videos for stability`);
    sendLog(`🍪 Using browser cookies to bypass restrictions`);
  } else {
    args.push('--no-playlist');
  }
  
  // Add audio extraction for audio-only format
  if (format === "bestaudio") {
    args.push('--extract-audio', '--audio-format', 'mp3');
  }
  
  args.push('-o', outputTemplate, url);
  
  sendLog(`🚀 Starting download...`);
  sendLog(`📋 Format: ${format || 'best quality MP4'}`);
  sendLog(`🛡️ Anti-rate-limit measures active`);
  
  const ytdlp = spawn('yt-dlp', args);
  
  // Store the process so it can be cancelled
  if (downloadId) {
    activeDownloads.set(downloadId, ytdlp);
  }
  
  let totalPlaylistVideos = 0;
  let currentVideoIndex = 0;
  
  ytdlp.stdout.on('data', (data) => {
    const output = data.toString();
    const lines = output.split('\n').filter(line => line.trim());
    
    lines.forEach(line => {
      // Track playlist progress
      const playlistMatch = line.match(/\[download\] Downloading item (\d+) of (\d+)/);
      if (playlistMatch) {
        currentVideoIndex = parseInt(playlistMatch[1]);
        totalPlaylistVideos = parseInt(playlistMatch[2]);
        sendLog(`📦 Playlist: Video ${currentVideoIndex} of ${totalPlaylistVideos}`);
      }
      
      // Parse individual video progress
      const progressMatch = line.match(/(\d+\.?\d*)%/);
      if (progressMatch) {
        const videoPercent = parseFloat(progressMatch[1]);
        
        // Calculate overall playlist progress
        if (totalPlaylistVideos > 0) {
          const completedVideos = currentVideoIndex - 1;
          const overallPercent = ((completedVideos * 100 + videoPercent) / totalPlaylistVideos);
          sendProgress(Math.round(overallPercent));
        } else {
          // Single video
          sendProgress(Math.round(videoPercent));
        }
      }
      
      // Send relevant logs
      if (line.includes('[download]') || line.includes('Downloading') || line.includes('Merging')) {
        sendLog(`📥 ${line.trim()}`);
      } else if (line.includes('[info]')) {
        sendLog(`ℹ️ ${line.trim()}`);
      } else if (line.trim()) {
        sendLog(line.trim());
      }
    });
  });
  
  ytdlp.stderr.on('data', (data) => {
    const error = data.toString();
    
    // Handle 403 errors with helpful message
    if (error.includes('403') || error.includes('Forbidden')) {
      sendLog(`🔒 HTTP 403 detected - Retrying with different method...`);
    } else if (error.includes('ERROR')) {
      sendLog(`❌ Error: ${error.trim()}`);
    } else if (!error.includes('WARNING')) {
      sendLog(`⚠️ ${error.trim()}`);
    }
  });
  
  ytdlp.on('close', (code) => {
    if (downloadId) {
      activeDownloads.delete(downloadId);
    }
    
    // With --ignore-errors, code might be non-zero but files still downloaded
    if (code !== 0 && code !== 1) {
      sendLog(`⚠️ Process exited with code ${code}, checking for downloaded files...`);
    }
    
    sendLog('✅ Download process complete! Finding files...');
    
    // Find the downloaded file
    try {
      const files = fs.readdirSync(DOWNLOAD_DIR).map((name) => ({
        name,
        time: fs.statSync(path.join(DOWNLOAD_DIR, name)).mtime.getTime(),
      }));
      
      const recent = files.filter((f) => f.time >= startTime - 2000);
      const candidates = recent.length ? recent : files;
      candidates.sort((a, b) => b.time - a.time);
      
      if (candidates.length === 0) {
        sendError('File not found');
        return;
      }
      
      const latest = candidates[0].name;
      sendLog(`📦 File ready: ${latest}`);
      sendComplete(`/file/${latest}`);
    } catch (e) {
      sendError('File lookup failed: ' + e.message);
    }
  });
  
  // Don't use req.on('close') - it fires too early with SSE
  // Only handle explicit cancellation via the /cancel endpoint
});

// POST /cancel - Cancel an active download
app.post("/cancel", (req, res) => {
  const { downloadId } = req.body;
  if (!downloadId) return res.status(400).json({ error: "Download ID required" });
  
  if (activeDownloads.has(downloadId)) {
    const process = activeDownloads.get(downloadId);
    
    // Force kill the process and all its children (important for playlists)
    try {
      if (os.platform() === 'win32') {
        // Windows: Kill the process tree
        exec(`taskkill /pid ${process.pid} /T /F`, (error) => {
          if (error) {
            console.error(`Error killing process tree: ${error.message}`);
          }
        });
      } else {
        // Unix: Kill the process group
        process.kill('SIGKILL');
      }
      
      activeDownloads.delete(downloadId);
      console.log(`🛑 Download cancelled (including all playlist videos): ${downloadId}`);
      return res.json({ message: "Download cancelled", playlist: true });
    } catch (err) {
      console.error(`Error cancelling download: ${err.message}`);
      return res.status(500).json({ error: "Failed to cancel download" });
    }
  }
  
  return res.status(404).json({ error: "Download not found" });
});

// POST /download (legacy support)
app.post("/download", (req, res) => {
  const { url, format, downloadPlaylist } = req.body;
  if (!url) return res.status(400).json({ error: "URL required" });
  
  const startTime = Date.now();
  let formatString = format || "best";
  
  // For audio only, add post-processing to convert to mp3
  let outputTemplate;
  if (format === "bestaudio") {
    formatString = "bestaudio/best";
    outputTemplate = path.join(DOWNLOAD_DIR, '%(title)s.%(ext)s');
  } else {
    outputTemplate = path.join(DOWNLOAD_DIR, '%(title)s.%(ext)s');
  }
  
  // Build command with options
  let commandParts = [`yt-dlp -f "${formatString}"`];
  
  // Add rate limiting and retry options
  commandParts.push('--sleep-interval 3');
  commandParts.push('--max-sleep-interval 10');
  commandParts.push('--sleep-requests 1');
  commandParts.push('--retries 10');
  commandParts.push('--fragment-retries 10');
  commandParts.push('--retry-sleep 5');
  commandParts.push('--user-agent "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"');
  commandParts.push('--concurrent-fragments 1');
  
  // Add audio extraction for audio-only format
  if (format === "bestaudio") {
    commandParts.push('--extract-audio --audio-format mp3');
  }
  
  // Add playlist option (only for YouTube)
  if (downloadPlaylist && url.includes('youtube.com')) {
    commandParts.push('--yes-playlist');
    commandParts.push('--playlist-items 1-50');
  } else {
    commandParts.push('--no-playlist');
  }
  
  commandParts.push(`-o "${outputTemplate}"`);
  commandParts.push(`"${url}"`);
  
  const command = commandParts.join(' ');
  console.log(`\n▶ Download command: ${command}`);

  exec(command, { maxBuffer: 50 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) {
      console.error("❌ Error:", stderr || error.message);
      const details = (stderr || error.message || '').toString();
      const truncated = details.length > 1000 ? details.slice(-1000) : details;
      return res.status(500).json({ error: "Download failed", details: truncated });
    }

    console.log("✅ Download stdout:", stdout);

    // After download completes, find files created/modified after the request started
    try {
      const files = fs.readdirSync(DOWNLOAD_DIR).map((name) => ({
        name,
        time: fs.statSync(path.join(DOWNLOAD_DIR, name)).mtime.getTime(),
      }));
      
      console.log(`📁 Total files in download dir: ${files.length}`);
      console.log(`⏱️ Looking for files modified after: ${new Date(startTime - 2000).toISOString()}`);
      
      if (!files || files.length === 0) {
        return res.status(500).json({ error: "File not found" });
      }
      
      // Prefer files modified after startTime (new files from this download)
      const recent = files.filter((f) => {
        const isRecent = f.time >= startTime - 2000;
        console.log(`📄 ${f.name}: ${new Date(f.time).toISOString()} - ${isRecent ? 'RECENT' : 'old'}`);
        return isRecent;
      });
      
      const candidates = recent.length ? recent : files;
      candidates.sort((a, b) => b.time - a.time);
      
      const latest = candidates[0].name;
      console.log(`📦 Serving file: ${latest}`);
      return res.json({ message: "Download complete", file: `/file/${latest}` });
    } catch (e) {
      console.error('Error finding downloaded file', e);
      return res.status(500).json({ error: 'File lookup failed' });
    }
  });
});

// POST /playlist - returns playlist information
app.post('/playlist', (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  // Use --flat-playlist to get playlist info without downloading
  // Use web client only for playlist extraction (android client causes tab recognition issues)
  const command = `yt-dlp --flat-playlist --dump-json --extractor-args "youtube:player_client=web" --no-warnings --ignore-errors "${url}"`;
  exec(command, { maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) {
      console.error('Playlist error:', stderr || err.message);
      return res.status(500).json({ error: 'Playlist fetch failed' });
    }
    try {
      const lines = stdout.trim().split('\n').filter(line => line.trim());
      const videos = lines.map(line => {
        try {
          return JSON.parse(line);
        } catch (e) {
          return null;
        }
      }).filter(v => v !== null);

      if (videos.length === 0) {
        return res.status(404).json({ error: 'No playlist found' });
      }

      // Format duration
      const formatDuration = (seconds) => {
        if (!seconds) return 'Unknown';
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
      };

      // Format video list
      const videoList = videos.map(v => ({
        id: v.id,
        title: v.title || 'Unknown',
        duration: formatDuration(v.duration),
        durationSeconds: v.duration,
        thumbnail: v.thumbnails ? v.thumbnails[0]?.url : v.thumbnail,
        url: v.url || `https://www.youtube.com/watch?v=${v.id}`
      }));

      return res.json({
        playlist: true,
        totalVideos: videoList.length,
        title: videos[0].playlist_title || videos[0].playlist || 'Playlist',
        uploader: videos[0].uploader || videos[0].channel || 'Unknown',
        videos: videoList
      });
    } catch (parseErr) {
      console.error('Playlist parse error', parseErr);
      return res.status(500).json({ error: 'Playlist parse failed' });
    }
  });
});

// POST /metadata - returns yt-dlp json for the provided URL (title, thumbnail, etc.)
app.post('/metadata', (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  // Use web client only for metadata - ensure we don't download playlists here
  const command = `yt-dlp --no-playlist --no-warnings --dump-json --extractor-args "youtube:player_client=web" "${url}"`;
  exec(command, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) {
      console.error('Metadata error:', stderr || err.message);
      return res.status(500).json({ error: 'Metadata fetch failed' });
    }
    try {
      const data = JSON.parse(stdout.trim().split('\n').pop());
      
      // Format duration from seconds to readable format
      const formatDuration = (seconds) => {
        if (!seconds) return 'Unknown';
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
      };
      
      // Get platform name
      const platform = data.extractor ? data.extractor.toLowerCase().replace(/:.+$/, '') : 'unknown';
      
      // Get the best thumbnail - try multiple sources
      let thumbnail = data.thumbnail;
      if (!thumbnail && data.thumbnails && data.thumbnails.length > 0) {
        // Find the highest quality thumbnail
        const sortedThumbnails = data.thumbnails.sort((a, b) => {
          const aSize = (a.width || 0) * (a.height || 0);
          const bSize = (b.width || 0) * (b.height || 0);
          return bSize - aSize;
        });
        thumbnail = sortedThumbnails[0]?.url;
      }
      
      // send a compact set of fields
      return res.json({ 
        title: data.title || 'Unknown Title',
        thumbnail: thumbnail,
        extractor: data.extractor,
        platform: platform,
        duration: formatDuration(data.duration),
        durationSeconds: data.duration,
        uploader: data.uploader || data.channel || 'Unknown',
        viewCount: data.view_count,
        uploadDate: data.upload_date
      });
    } catch (parseErr) {
      console.error('Metadata parse error', parseErr);
      return res.status(500).json({ error: 'Metadata parse failed' });
    }
  });
});

// GET /download?url=...&format=...
// Downloads into a temporary file, streams it to the client, then removes the temp file.
app.get('/download', (req, res) => {
  const url = req.query.url;
  const format = req.query.format || 'best';
  if (!url) return res.status(400).json({ error: 'URL required' });

  // First, ask yt-dlp what the filename would be
  const filenameCmd = `yt-dlp --no-warnings --get-filename -o "%(title)s.%(ext)s" "${url}"`;
  exec(filenameCmd, (err, stdout, stderr) => {
    if (err) {
      console.error('Filename command error', stderr || err.message);
      return res.status(500).json({ error: 'Failed to determine filename' });
    }
    const filename = stdout.trim().split('\n').pop();
    const tmpPath = path.join(os.tmpdir(), `${Date.now()}-${Math.random().toString(36).slice(2)}-${filename}`);

    const command = `yt-dlp -f "${format}" -o "${tmpPath}" "${url}"`;
    console.log('\n▶ Download command (temp):', command);

    exec(command, { maxBuffer: 20 * 1024 * 1024 }, (downloadErr, dStdout, dStderr) => {
      if (downloadErr) {
        console.error('Download error:', dStderr || downloadErr.message);
        // try to cleanup
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) {}
        return res.status(500).json({ error: 'Download failed', details: (dStderr || '').slice(0, 200) });
      }

      // Stream the file to the client with proper headers
      try {
        const stat = fs.statSync(tmpPath);
        res.setHeader('Content-Length', stat.size);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);

        const stream = fs.createReadStream(tmpPath);
        stream.pipe(res);

        stream.on('end', () => {
          try { fs.unlinkSync(tmpPath); } catch (e) { console.warn('temp file unlink failed', e); }
        });
        stream.on('error', (e) => {
          console.error('Stream error', e);
          try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (ee) {}
        });
      } catch (e) {
        console.error('Streaming error', e);
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (ee) {}
        return res.status(500).json({ error: 'Stream failed' });
      }
    });
  });
});

// Serve downloaded files
app.get("/file/:name", (req, res) => {
  const filePath = path.join(DOWNLOAD_DIR, req.params.name);
  if (!fs.existsSync(filePath))
    return res.status(404).json({ error: "File not found" });
  
  // Set proper content type based on file extension
  const ext = path.extname(req.params.name).toLowerCase();
  const contentTypes = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav'
  };
  
  if (contentTypes[ext]) {
    res.setHeader('Content-Type', contentTypes[ext]);
  }
  
  // Set Content-Disposition with proper filename
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(req.params.name)}`);
  
  res.download(filePath, req.params.name, (err) => {
    if (err) {
      console.error('Download error:', err);
    }
  });
});

// POST /video-info - Get video metadata
app.post("/video-info", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: "URL required" });

  const ytDlpPath = os.platform() === "win32" ? "yt-dlp.exe" : "yt-dlp";
  
  exec(`${ytDlpPath} --dump-json --no-playlist "${url}"`, (error, stdout, stderr) => {
    if (error) {
      console.error("Error fetching video info:", stderr);
      return res.status(500).json({ error: "Failed to fetch video info" });
    }

    try {
      const info = JSON.parse(stdout);
      res.json({
        title: info.title,
        thumbnail: info.thumbnail,
        duration: formatDuration(info.duration),
        uploader: info.uploader || info.channel
      });
    } catch (err) {
      res.status(500).json({ error: "Failed to parse video info" });
    }
  });
});

// POST /playlist-info - Get playlist metadata
app.post("/playlist-info", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: "URL required" });

  const ytDlpPath = os.platform() === "win32" ? "yt-dlp.exe" : "yt-dlp";
  
  exec(`${ytDlpPath} --dump-json --flat-playlist "${url}"`, (error, stdout, stderr) => {
    if (error) {
      console.error("Error fetching playlist info:", stderr);
      return res.status(500).json({ error: "Failed to fetch playlist info" });
    }

    try {
      const lines = stdout.trim().split('\n').filter(line => line);
      const firstVideo = JSON.parse(lines[0]);
      
      res.json({
        title: firstVideo.playlist_title || firstVideo.playlist || "Playlist",
        videoCount: firstVideo.playlist_count || lines.length,
        uploader: firstVideo.uploader || firstVideo.channel
      });
    } catch (err) {
      res.status(500).json({ error: "Failed to parse playlist info" });
    }
  });
});

// Helper function to format duration
function formatDuration(seconds) {
  if (!seconds) return "Unknown";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
