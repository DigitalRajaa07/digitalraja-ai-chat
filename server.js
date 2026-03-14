const express = require("express");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const dotenv = require("dotenv");
const multer = require("multer");
const { createClient } = require('@supabase/supabase-js');

// Load Environment Variables
dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // allow all origins for now
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Basic Route
app.get("/", (req, res) => {
  res.send("DigitalRaja Chat Server is running!");
});

// Supabase Setup
const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_KEY || "";
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

if (!supabase) {
  console.warn("WARNING: SUPABASE_URL or SUPABASE_KEY missing. Image uploads will fail.");
} else {
  console.log("Supabase client initialized successfully.");
}

// Multer memory storage (upload directly to Supabase)
const storage = multer.memoryStorage();
const upload = multer({ storage });

// Upload Endpoint
app.post("/upload", upload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No image file provided." });
  if (!supabase) return res.status(500).json({ error: "Supabase storage not configured on server." });

  try {
    const filename = `${Date.now()}-${req.file.originalname}`;
    
    // Upload image to Supabase 'chat-uploads' bucket
    const { data, error } = await supabase.storage
      .from('chat-uploads')
      .upload(`digitalraja_chat/${filename}`, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false
      });

    if (error) {
      console.error("Supabase upload error:", error);
      return res.status(500).json({ error: "Supabase upload failed." });
    }

    // Get the public URL
    const { data: { publicUrl } } = supabase.storage
      .from('chat-uploads')
      .getPublicUrl(`digitalraja_chat/${filename}`);

    res.json({ imageUrl: publicUrl });
  } catch (error) {
    console.error("Error in upload route:", error);
    res.status(500).json({ error: "Failed to process upload." });
  }
});

// Database Connection
mongoose
  .connect(process.env.MONGO_URI || "mongodb://localhost:27017/digitalraja")
  .then(() => console.log("MongoDB connected successfully."))
  .catch((err) => console.log("MongoDB connection error:", err));

// Socket.io Logic
io.on("connection", (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Listen for new messages
  socket.on("send_message", (data) => {
    // Expected data: { sender, text, imageUrl, replyTo, timestamp }
    io.emit("receive_message", data); // broadcast to everyone
  });

  socket.on("disconnect", () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
