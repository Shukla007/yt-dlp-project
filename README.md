# 🎥 YT-DLP Video Downloader

A modern, full-stack web application for downloading videos from YouTube and 1000+ other platforms with real-time progress tracking, playlist support, and an intuitive user interface.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![React](https://img.shields.io/badge/React-19.1.1-61dafb.svg)
![Node.js](https://img.shields.io/badge/Node.js-Express-green.svg)

## ✨ Features

- **🎬 Multi-Platform Support** - Download videos from YouTube and 1000+ other platforms
- **📊 Real-Time Progress** - Live download progress tracking with Server-Sent Events (SSE)
- **📋 Playlist Downloads** - Download entire playlists with automatic rate limiting
- **🎯 Multiple Quality Options** - Choose from Best, 1080p, 720p, or Audio-only formats
- **👁️ Live Preview** - Instant video/playlist preview with thumbnails and metadata
- **📝 Download Logs** - Real-time streaming logs for complete visibility
- **⏸️ Download Control** - Pause, resume, or cancel downloads anytime
- **🎨 Modern UI** - Responsive design with Tailwind CSS and smooth animations
- **🔄 Smart Caching** - Automatic preview caching for faster user experience

## 🚀 Tech Stack

### Frontend
- **React 19.1.1** - Modern UI library with hooks
- **Vite** - Lightning-fast build tool
- **Tailwind CSS** - Utility-first CSS framework
- **Framer Motion** - Smooth animations
- **Axios** - HTTP client for API calls

### Backend
- **Node.js** - JavaScript runtime
- **Express.js** - Web application framework
- **yt-dlp** - Video download engine
- **CORS** - Cross-origin resource sharing
- **Server-Sent Events (SSE)** - Real-time progress streaming

## 📋 Prerequisites

Before running this application, ensure you have the following installed:

- **Node.js** (v14 or higher)
- **npm** or **yarn**
- **yt-dlp** - [Installation Guide](https://github.com/yt-dlp/yt-dlp#installation)
- **FFmpeg** - [Download FFmpeg](https://ffmpeg.org/download.html)

### Installing yt-dlp

**Windows:**
```powershell
# Using winget
winget install yt-dlp

# Or download from GitHub releases
# https://github.com/yt-dlp/yt-dlp/releases
```

**macOS:**
```bash
brew install yt-dlp
```

**Linux:**
```bash
sudo wget https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -O /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
```

## 🛠️ Installation

### 1. Clone the repository
```bash
git clone https://github.com/yourusername/yt-dlp-video-downloader.git
cd yt-dlp-video-downloader
```

### 2. Install Backend Dependencies
```bash
cd backend
npm install
```

### 3. Install Frontend Dependencies
```bash
cd ../frontend/yt-dlp-react
npm install
```

## 🎯 Usage

### Start the Backend Server
```bash
cd backend
npm start
```
The server will run on `http://localhost:5000`

### Start the Frontend Development Server
```bash
cd frontend/yt-dlp-react
npm run dev
```
The application will be available at `http://localhost:5173`

## 📁 Project Structure

```
yt-dlp-project/
├── backend/
│   ├── server.js              # Express server with SSE endpoints
│   ├── package.json           # Backend dependencies
│   └── downloads/             # Downloaded files storage
│
├── frontend/
│   └── yt-dlp-react/
│       ├── src/
│       │   ├── App.jsx        # Main application component
│       │   ├── main.jsx       # React entry point
│       │   ├── index.css      # Global styles
│       │   └── components/
│       │       └── ui/        # Reusable UI components
│       ├── package.json       # Frontend dependencies
│       └── vite.config.js     # Vite configuration
│
└── README.md
```

## 🔌 API Endpoints

### `POST /download-stream`
Stream download with real-time progress
```json
{
  "url": "https://youtube.com/watch?v=...",
  "format": "best",
  "downloadPlaylist": false,
  "downloadId": "unique-id"
}
```

### `POST /video-info`
Get video metadata and preview
```json
{
  "url": "https://youtube.com/watch?v=..."
}
```

### `POST /playlist-info`
Get playlist metadata and video count
```json
{
  "url": "https://youtube.com/playlist?list=..."
}
```

### `POST /cancel`
Cancel active download
```json
{
  "downloadId": "unique-id"
}
```

## 🎨 Features in Detail

### Real-Time Progress Tracking
- Uses Server-Sent Events (SSE) for live updates
- Displays download percentage, speed, and ETA
- Shows detailed logs of the download process

### Playlist Support
- Download up to 25 videos from a playlist
- Automatic rate limiting to prevent blocking
- Preview playlist with video count and thumbnails

### Smart Format Selection
- **Best**: Highest quality MP4 with audio
- **1080p**: Full HD video with audio
- **720p**: HD video with audio
- **Audio Only**: Best quality audio extraction

### Error Handling
- Automatic retry on failures (up to 20 retries)
- Fragment retry for network issues
- User-friendly error messages

## 🚀 Deployment

### Backend Deployment (Heroku/Railway/Render)
1. Set environment variables if needed
2. Ensure `yt-dlp` and `ffmpeg` are available in the deployment environment
3. Deploy using platform-specific instructions

### Frontend Deployment (Vercel/Netlify)
1. Build the frontend:
```bash
cd frontend/yt-dlp-react
npm run build
```
2. Deploy the `dist` folder to your hosting platform
3. Update API endpoint URLs in the code

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## ⚠️ Disclaimer

This tool is for educational purposes only. Please respect copyright laws and terms of service of the platforms you download from. Only download content you have the right to download.

## 🙏 Acknowledgments

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) - Powerful video download tool
- [FFmpeg](https://ffmpeg.org/) - Multimedia processing framework
- [React](https://react.dev/) - UI library
- [Tailwind CSS](https://tailwindcss.com/) - CSS framework
- [Vite](https://vitejs.dev/) - Build tool

## 📧 Contact

For questions or support, please open an issue on GitHub.

---

Made with ❤️ by Abhishek Kumar Shukla
