import { initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

// Firebase config
const firebaseConfig = {
    apiKey: "AIzaSyDHXsOkRKsWmP1sVXewCMi-UgWAZ_bSSs8",
    authDomain: "titan-s-gym.firebaseapp.com",
    projectId: "titan-s-gym",
    storageBucket: "titan-s-gym.firebasestorage.app",
    messagingSenderId: "1072648769617",
    appId: "1:1072648769617:web:585c4771710684738fa870",
    measurementId: "G-Q5628B94NR"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Hide body until session check
document.body.style.display = "none";

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "users", user.uid));
        const isAdmin = userDoc.exists() && userDoc.data().isAdmin;
        
        if (isAdmin) {
            window.location.href = "admin.html";
        } else {
            window.location.href = "dashboard.html";
        }
    } else {
        document.body.style.display = "block";
    }
});

const loginForm = document.getElementById("loginForm");
const statusMsg = document.getElementById("statusMsg");

// LOGIN
loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const loginBtn = loginForm.querySelector("button");
    loginBtn.disabled = true;

    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;

    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        const userDoc = await getDoc(doc(db, "users", user.uid));
        const isAdmin = userDoc.exists() && userDoc.data().isAdmin;

        statusMsg.textContent = "✅ Login successful! Redirecting...";

        setTimeout(() => {
            if (isAdmin) window.location.href = "admin.html";
            else window.location.href = "dashboard.html";
        }, 1000);

    } catch (error) {
        statusMsg.textContent = `❌ Error: ${error.message}`;
    } finally {
        loginBtn.disabled = false;
    }
});

// FORGOT PASSWORD
const forgetLink = document.getElementById("forgetLink");
forgetLink.addEventListener("click", async (e) => {
    e.preventDefault();
    const email = document.getElementById("email").value;

    if (!email) {
        statusMsg.textContent = "❌ Please enter your email first";
        return;
    }

    try {
        await sendPasswordResetEmail(auth, email);
        statusMsg.textContent = "✅ Password reset email sent! Check your inbox.";
    } catch (error) {
        statusMsg.textContent = `❌ Error: ${error.message}`;
    }
});
