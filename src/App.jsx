import { useState, useEffect, useRef } from 'react'
import { io } from 'socket.io-client'
import { Send, Image as ImageIcon, Reply, X, User, Loader2, Mic, Square, Play, Pause } from 'lucide-react'
import axios from 'axios'

const SOCKET_SERVER_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5001";

function App() {
  const [socket, setSocket] = useState(null)
  const [messages, setMessages] = useState([])
  const [inputMessage, setInputMessage] = useState("")
  const [currentUser, setCurrentUser] = useState(null) // { name: '', role: '' }
  const [loginName, setLoginName] = useState("")
  const [loginRole, setLoginRole] = useState("Student")
  const [loginPin, setLoginPin] = useState("")
  const [loginError, setLoginError] = useState("")
  const [activeChannel, setActiveChannel] = useState("general") // general | doubts
  const [replyTo, setReplyTo] = useState(null)
  
  const [selectedImage, setSelectedImage] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef(null)
  
  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false)
  const [audioBlob, setAudioBlob] = useState(null)
  const [recordingTime, setRecordingTime] = useState(0)
  const mediaRecorderRef = useRef(null)
  const chunksRef = useRef([])
  const recordingTimerRef = useRef(null)
  
  const messagesEndRef = useRef(null)

  useEffect(() => {
    const newSocket = io(SOCKET_SERVER_URL)
    setSocket(newSocket)

    newSocket.on("receive_message", (data) => {
      setMessages((prev) => [...prev, data])
    })

    return () => newSocket.close()
  }, [])

  useEffect(() => {
    // Scroll to bottom on new message
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  const handleLogin = (e) => {
    e.preventDefault()
    setLoginError("")
    
    if (loginRole === "Master" && loginPin !== "1430") {
      setLoginError("Invalid Master PIN")
      return
    }

    if (loginName.trim()) {
      setCurrentUser({ name: loginName, role: loginRole })
    }
  }

  const handleImageSelect = (e) => {
    const file = e.target.files[0]
    if (file) {
      if (file.size > 5 * 1024 * 1024) { // 5MB limit
         alert('Image size should be less than 5MB')
         return
      }
      setSelectedImage(file)
      setImagePreview(URL.createObjectURL(file))
    }
  }

  const cancelImageSelection = () => {
    setSelectedImage(null)
    setImagePreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  // Audio Recording Handlers
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        setAudioBlob(blob)
        // Stop all tracks to release microphone
        stream.getTracks().forEach(track => track.stop())
      }

      mediaRecorder.start()
      setIsRecording(true)
      setRecordingTime(0)
      
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1)
      }, 1000)

    } catch (err) {
      console.error("Error accessing microphone:", err)
      alert("Microphone access is required to record voice messages.")
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
      clearInterval(recordingTimerRef.current)
    }
  }

  const cancelRecording = () => {
    if (isRecording) stopRecording()
    setAudioBlob(null)
    setRecordingTime(0)
    chunksRef.current = []
  }

  const formatRecordingTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }


  const handleSendMessage = async (e) => {
    e.preventDefault()
    
    if (!inputMessage.trim() && !selectedImage && !audioBlob) return;
    if (!socket) return;

    let imageUrl = null;
    let audioUrl = null;

    // Upload Image or Audio (Same endpoint for now, but different field name if we had one. We'll reuse 'image' field for simplicity or modify backend)
    // Actually, Multer accepts any file if we change the backend, but since it's `upload.single('image')`, we'll send audio as 'image' too.
    if (selectedImage || audioBlob) {
      setIsUploading(true)
      const formData = new FormData()
      
      if (selectedImage) {
        formData.append('image', selectedImage)
      } else if (audioBlob) {
        formData.append('image', audioBlob, 'voicemessage.webm') // Backend multer configured for 'image' field specifically
      }
      
      try {
        const response = await axios.post(`${SOCKET_SERVER_URL}/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        })
        if (selectedImage) imageUrl = response.data.imageUrl;
        if (audioBlob) audioUrl = response.data.imageUrl;
      } catch (error) {
        console.error("Upload error", error)
        alert("Failed to upload. Please try again.")
        setIsUploading(false)
        return
      }
      setIsUploading(false)
    }

    const messageData = {
      id: Date.now().toString(),
      sender: currentUser.name,
      role: currentUser.role,
      text: inputMessage,
      imageUrl: imageUrl,
      audioUrl: audioUrl,
      replyTo: replyTo,
      channel: activeChannel,
      timestamp: new Date().toISOString()
    }
    
    socket.emit("send_message", messageData)
    setInputMessage("")
    setReplyTo(null)
    cancelImageSelection()
    cancelRecording()
  }

  // Filter messages for current channel
  const currentChannelMessages = messages.filter(msg => (msg.channel || 'general') === activeChannel);

  // --- LOGIN SCREEN ---
  if (!currentUser) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-900 px-4">
        <div className="bg-slate-800 p-8 rounded-2xl shadow-xl w-full max-w-md border border-slate-700">
          <div className="flex justify-center mb-6">
            <div className="bg-blue-500 p-3 rounded-full shadow-lg shadow-blue-500/30">
              <User className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-center text-white mb-2">DigitalRaja Ai Chat</h1>
          <p className="text-slate-400 text-center mb-8">Join the Ai learning community</p>
          
          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">Your Name</label>
              <input 
                type="text" 
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all placeholder-slate-400"
                placeholder="Enter your name..."
                required
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">Your Role</label>
              <select 
                value={loginRole}
                onChange={(e) => {
                  setLoginRole(e.target.value)
                  setLoginError("")
                }}
                className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
              >
                <option value="Student">Student</option>
                <option value="Master">Master (DigitalRaja)</option>
              </select>
            </div>

            {loginRole === "Master" && (
              <div className="animate-in fade-in slide-in-from-top-2">
                <label className="block text-sm font-medium text-slate-300 mb-2">Master PIN</label>
                <input 
                  type="password" 
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all placeholder-slate-400"
                  placeholder="Enter secret PIN..."
                  required
                />
              </div>
            )}
            
            {loginError && (
              <div className="text-red-400 text-sm py-1 font-medium text-center bg-red-500/10 border border-red-500/20 rounded-lg animate-in fade-in">
                {loginError}
              </div>
            )}
            
            <button 
              type="submit" 
              className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl transition-colors shadow-lg shadow-blue-600/20"
            >
              Join Ai Classroom
            </button>
          </form>
        </div>
      </div>
    )
  }

  // --- MAIN CHAT UI ---
  return (
    <div className="flex h-screen bg-slate-900 text-slate-100 font-sans">
      
      {/* Sidebar - Members / Channels */}
      <div className="hidden md:flex flex-col w-72 bg-slate-800 border-r border-slate-700">
        <div className="p-4 border-b border-slate-700">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <div className="w-3 h-3 bg-green-500 rounded-full"></div>
            DigitalRaja Ai
          </h2>
          <p className="text-sm text-slate-400 mt-1">Classroom Community</p>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-6">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Channels</h3>
            <div className="space-y-1">
              <button 
                onClick={() => setActiveChannel("general")}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${activeChannel === 'general' ? 'bg-slate-700/50 text-blue-400' : 'text-slate-400 hover:bg-slate-700/50 hover:text-slate-200'}`}
              >
                <span className="text-slate-500">#</span> General Chat
              </button>
              <button 
                onClick={() => setActiveChannel("doubts")}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${activeChannel === 'doubts' ? 'bg-slate-700/50 text-blue-400' : 'text-slate-400 hover:bg-slate-700/50 hover:text-slate-200'}`}
              >
                <span className="text-slate-500">#</span> Doubts & Q&A
              </button>
            </div>
          </div>
          
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Online Now (Demo)</h3>
            <div className="space-y-3">
              <div className="flex items-center gap-3 px-2">
                <div className="relative">
                  <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-sm font-bold">
                    {currentUser.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-slate-800 rounded-full"></div>
                </div>
                <div>
                  <div className="text-sm font-medium text-slate-200">{currentUser.name} (You)</div>
                  <div className="text-xs text-slate-400">{currentUser.role}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="p-4 bg-slate-800 border-t border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center font-bold">
                   {currentUser.name.charAt(0).toUpperCase()}
                </div>
                <div className="text-sm font-medium truncat max-w-[120px]">{currentUser.name}</div>
            </div>
            <button 
              onClick={() => setCurrentUser(null)}
              className="text-xs text-red-400 hover:text-red-300 transition-colors"
            >
              Logout
            </button>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col bg-slate-900 relative">
        {/* Chat Header */}
        <div className="h-16 px-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/90 backdrop-blur-sm z-10">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold text-white">
              # {activeChannel === 'general' ? 'General Chat' : 'Doubts & Q&A'}
            </span>
          </div>
        </div>

        {/* Messages List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {currentChannelMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-500">
              <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mb-4">
                <Send className="w-8 h-8 text-slate-600" />
              </div>
              <p>No messages yet. Start the conversation!</p>
            </div>
          ) : (
            currentChannelMessages.map((msg, index) => {
              const isMine = msg.sender === currentUser.name;
              const isMaster = msg.role === 'Master';
              
              return (
                <div key={index} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} animate-in fade-in slide-in-from-bottom-2`}>
                  
                  {/* Message Sender Info & Badge */}
                  <div className="flex items-center gap-2 mb-1">
                    {!isMine && (
                      <span className="text-sm font-medium text-slate-300">
                        {msg.sender}
                      </span>
                    )}
                    {isMaster && (
                      <span className="bg-blue-500/20 text-blue-400 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border border-blue-500/30">
                        Master
                      </span>
                    )}
                    {isMine && (
                      <span className="text-sm font-medium text-slate-400">
                        You
                      </span>
                    )}
                  </div>

                  {/* Message Bubble */}
                  <div className={`group relative max-w-[80%] md:max-w-[70%] rounded-2xl p-4 ${
                    isMine 
                      ? 'bg-blue-600 text-white rounded-tr-sm' 
                      : isMaster 
                        ? 'bg-slate-800 border border-blue-500/30 text-slate-200 rounded-tl-sm shadow-[0_0_15px_rgba(59,130,246,0.1)]' 
                        : 'bg-slate-800 text-slate-200 rounded-tl-sm border border-slate-700'
                  }`}>
                    
                    {/* Reply Context (if any) */}
                    {msg.replyTo && (
                      <div className={`mb-3 pl-3 py-1 border-l-2 text-sm rounded ${
                        isMine ? 'border-blue-300 bg-blue-700/50 text-blue-100' : 'border-slate-500 bg-slate-700/50 text-slate-300'
                      }`}>
                        <div className="font-semibold text-xs mb-0.5">{msg.replyTo.sender}</div>
                        <div className="truncate opacity-80">{msg.replyTo.text}</div>
                      </div>
                    )}

                    {/* Image Attachment (if any) */}
                    {msg.imageUrl && (
                      <div className="mb-2 rounded-lg overflow-hidden border border-black/10">
                        <img 
                          src={msg.imageUrl} 
                          alt="Attachment" 
                          className="max-h-64 object-contain w-full bg-black/5"
                          loading="lazy"
                        />
                      </div>
                    )}

                    {/* Audio Attachment */}
                    {msg.audioUrl && (
                      <div className={`mb-2 p-2 rounded-xl flex items-center gap-3 ${isMine ? 'bg-blue-700/50' : 'bg-slate-700/50'}`}>
                        <audio controls className="h-10 max-w-[200px] md:max-w-xs" src={msg.audioUrl} />
                      </div>
                    )}

                    <div className="text-base leading-relaxed break-words whitespace-pre-wrap">
                      {msg.text}
                    </div>

                    {/* Time & Actions */}
                    <div className={`flex items-center justify-end gap-3 mt-2 ${isMine ? 'text-blue-200' : 'text-slate-400'}`}>
                      <span className="text-xs opacity-70">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      
                      {/* Action buttons (appear on hover) */}
                      <button 
                        onClick={() => setReplyTo(msg)}
                        className={`opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-md hover:bg-black/20`}
                        title="Reply"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 bg-slate-900 border-t border-slate-800">
          <div className="max-w-4xl mx-auto">
            {/* Active Reply Banner */}
            {replyTo && (
              <div className="mb-2 mx-4 px-4 py-2 bg-slate-800 border border-slate-700 rounded-t-xl flex items-center justify-between text-sm animate-in fade-in slide-in-from-bottom-2">
                <div className="flex items-center gap-2 text-slate-300 overflow-hidden">
                  <Reply className="w-4 h-4 text-blue-400" />
                  <span className="font-semibold">{replyTo.sender}:</span>
                  <span className="truncate opacity-80">{replyTo.text}</span>
                </div>
                <button 
                  onClick={() => setReplyTo(null)}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-700 rounded-md transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Active Image Preview Banner */}
            {imagePreview && (
              <div className="mb-2 mx-4 p-2 bg-slate-800 border border-slate-700 rounded-xl flex items-start justify-between relative animate-in fade-in zoom-in-95">
                <div className="h-24 w-24 rounded-lg overflow-hidden border border-slate-600">
                  <img src={imagePreview} alt="Preview" className="h-full w-full object-cover" />
                </div>
                <button 
                  onClick={cancelImageSelection}
                  className="absolute top-1 right-1 p-1 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Active Audio Banner */}
            {audioBlob && !isRecording && (
               <div className="mb-2 mx-4 p-3 bg-slate-800 border border-slate-700 rounded-xl flex items-center justify-between relative animate-in fade-in zoom-in-95">
                 <div className="flex items-center gap-3">
                   <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400">
                     <Mic className="w-5 h-5" />
                   </div>
                   <div>
                     <div className="text-sm font-medium text-slate-200">Voice Message Ready</div>
                     <div className="text-xs text-slate-400">{formatRecordingTime(recordingTime)}</div>
                   </div>
                 </div>
                 <button 
                   onClick={cancelRecording}
                   className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                 >
                   <X className="w-4 h-4" />
                 </button>
               </div>
            )}

            {/* Chat Input */}
            <form onSubmit={handleSendMessage} className={`relative flex items-end gap-2 bg-slate-800 border border-slate-700 rounded-2xl p-2 transition-colors focus-within:border-blue-500/50 focus-within:ring-1 focus-within:ring-blue-500/50 ${replyTo ? 'rounded-t-none border-t-0' : ''}`}>
              
              {!isRecording ? (
                <>
                  <input 
                    type="file" 
                    accept="image/*"
                    className="hidden" 
                    ref={fileInputRef}
                    onChange={handleImageSelect}
                  />

                  <button 
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="p-3 text-slate-400 hover:text-blue-400 hover:bg-slate-700/50 rounded-xl transition-colors shrink-0"
                    title="Upload Image"
                    disabled={isUploading || !!audioBlob}
                  >
                    <ImageIcon className="w-6 h-6" />
                  </button>

                  <textarea 
                    value={inputMessage}
                    onChange={(e) => {
                      let val = e.target.value;
                      if (val.length === 1) {
                        val = val.toUpperCase();
                      } else if (val.length > 1 && inputMessage.length === 0) {
                        val = val.charAt(0).toUpperCase() + val.slice(1);
                      }
                      setInputMessage(val);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage(e);
                      }
                    }}
                    disabled={!!audioBlob}
                    className="flex-1 max-h-32 min-h-[44px] bg-transparent text-white placeholder-slate-400 border-none focus:outline-none resize-none py-3 px-2 custom-scrollbar disabled:opacity-50"
                    placeholder={`Message ${replyTo ? 'as a reply' : (activeChannel === 'general' ? '#general' : '#doubts')}...`}
                    rows={1}
                  />

                  {/* Mic Button: Only show if NO text, NO image, NO audioblob */}
                  {!inputMessage.trim() && !selectedImage && !audioBlob && (
                    <button 
                      type="button"
                      onMouseDown={startRecording}
                      className="p-3 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors shrink-0"
                      title="Hold or Click to Record Voice"
                    >
                      <Mic className="w-6 h-6" />
                    </button>
                  )}
                </>
              ) : (
                /* Recording Active UI */
                <div className="flex-1 flex items-center justify-between px-4 h-[44px]">
                  <div className="flex items-center gap-3 text-red-400 animate-pulse">
                     <div className="w-3 h-3 rounded-full bg-red-500"></div>
                     <span className="font-medium text-sm">Recording {formatRecordingTime(recordingTime)}</span>
                  </div>
                  <button 
                    type="button"
                    onClick={stopRecording}
                    className="p-2 bg-red-500/20 text-red-500 hover:bg-red-500/30 rounded-lg transition-colors"
                  >
                    <Square className="w-4 h-4" />
                  </button>
                </div>
              )}
              
              {/* Send Button */}
              {(!isRecording && (inputMessage.trim() || selectedImage || audioBlob)) && (
                <button 
                  type="submit"
                  disabled={isUploading}
                  className={`p-3 rounded-xl transition-all shrink-0 bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-500/20`}
                >
                  {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5 -ml-0.5 mt-0.5" />}
                </button>
              )}
            </form>
            <div className="text-center mt-2 text-xs text-slate-500">
              Press Enter to send, Shift + Enter for new line.
            </div>
          </div>
        </div>
      </div>
      
    </div>
  )
}

export default App
