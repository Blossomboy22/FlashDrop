import express from "express";
import cors from "cors";
import multer from "multer";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { collection, addDoc, getDocs, query, where, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { storage, db } from "./firebaseConfig.js";

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

// 🔹 Generate random 6-character code
function generateCode() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return "FD-" + code;
}

// 🔹 Upload file route
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const { limit, duration } = req.body;
    const file = req.file;

    if (!file) return res.status(400).send("No file uploaded.");

    const code = generateCode();
    const fileRef = ref(storage, `uploads/${code}-${file.originalname}`);

    await uploadBytes(fileRef, file.buffer);
    const url = await getDownloadURL(fileRef);

    const expiry = Date.now() + {
      "30m": 30 * 60 * 1000,
      "1h": 60 * 60 * 1000,
      "2h": 2 * 60 * 60 * 1000,
      "6h": 6 * 60 * 60 * 1000,
      "12h": 12 * 60 * 60 * 1000,
      "24h": 24 * 60 * 60 * 1000
    }[duration || "1h"];

    await addDoc(collection(db, "files"), {
      code,
      url,
      name: file.originalname,
      limit: limit === "unlimited" ? Infinity : parseInt(limit),
      duration,
      expiry,
      downloads: 0,
      createdAt: Date.now()
    });

    res.json({ code, url });
  } catch (err) {
    console.error(err);
    res.status(500).send("Upload failed.");
  }
});

// 🔹 Download route
app.post("/download", async (req, res) => {
  try {
    const { code } = req.body;
    const q = query(collection(db, "files"), where("code", "==", code));
    const snapshot = await getDocs(q);

    if (snapshot.empty) return res.status(404).send("Invalid code.");

    const docData = snapshot.docs[0];
    const data = docData.data();

    if (Date.now() > data.expiry) {
      await deleteDoc(doc(db, "files", docData.id));
      return res.status(410).send("File expired.");
    }

    if (data.downloads >= data.limit && data.limit !== Infinity) {
      return res.status(403).send("Download limit reached.");
    }

    await updateDoc(doc(db, "files", docData.id), {
      downloads: data.downloads + 1
    });

    res.json({ url: data.url, name: data.name });
  } catch (err) {
    console.error(err);
    res.status(500).send("Download error.");
  }
});

app.listen(5000, () => console.log("✅ FlashDrop backend running on http://localhost:5000"));
