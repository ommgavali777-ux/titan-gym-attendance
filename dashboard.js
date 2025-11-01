// Firebase v12.1.0 imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  doc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

/* ----------------- Firebase config ----------------- */
const firebaseConfig = {
  apiKey: "AIzaSyDHXsOkRKsWmP1sVXewCMi-UgWAZ_bSSs8",
  authDomain: "titan-s-gym.firebaseapp.com",
  projectId: "titan-s-gym",
  storageBucket: "titan-s-gym.firebasestorage.app",
  messagingSenderId: "1072648769617",
  appId: "1:1072648769617:web:585c4771710684738fa870",
  measurementId: "G-Q5628B94NR",
};
/* --------------------------------------------------- */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* DOM Elements */
const welcomeMsg = document.getElementById("welcomeMsg");
const statusMsg = document.getElementById("statusMsg");
const logoutBtn = document.getElementById("logoutBtn");
const entryBtn = document.getElementById("entryBtn");
const exitBtn = document.getElementById("exitBtn");
const attendanceTable = document.getElementById("attendanceTable");
const clockProgress = document.getElementById("clockProgress");
const timeSpent = document.getElementById("timeSpent");

/* ---------------- Helper Functions ---------------- */
function safeToDate(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === "function") return ts.toDate();
  if (ts.seconds) return new Date(ts.seconds * 1000);
  if (typeof ts === "string" || typeof ts === "number") return new Date(ts);
  if (ts instanceof Date) return ts;
  return null;
}

function updateClock(durationMinutes) {
  const percent = Math.min((durationMinutes / 180) * 100, 100);
  const offset = 100 - percent;
  if (clockProgress) clockProgress.style.strokeDashoffset = offset;
  const h = Math.floor(durationMinutes / 60);
  const m = durationMinutes % 60;
  if (timeSpent) timeSpent.textContent = `${h}h ${m}m`;
}

// Sleep helper to pause for given milliseconds
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ---------------- Geolocation ---------------- */
const GYM_LOCATION = { lat: 19.06342, lng: 72.84528 }; // gym coordinates
const GEOFENCE_RADIUS = 1000; // meters

async function checkGeoPermission() {
  if (!navigator.permissions) return "unknown";
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state; // "granted" | "prompt" | "denied"
  } catch {
    return "unknown";
  }
}

async function requestLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      alert("❌ Geolocation not supported by browser.");
      reject();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        alert("⚠️ Please allow location access to mark attendance.");
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function distanceInMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/* ---------------- Verify Location & Show Status ---------------- */
async function verifyGymLocation() {
  try {
    const permission = await checkGeoPermission();

    if (permission === "denied") {
      statusMsg.textContent = "❌ Location access blocked. Enable in browser settings.";
      await sleep(2000);
      return { allowed: false, userLoc: null };
    }

    if (permission === "prompt") statusMsg.textContent = "⚠️ Location permission required. Prompting...";
    else if (permission === "granted") statusMsg.textContent = "✅ Location permission granted.";

    await sleep(2000); // Show permission status for 2 seconds

    const userLoc = await requestLocation().catch((err) => {
      statusMsg.textContent = "❌ Could not get location.";
      return null;
    });

    if (userLoc) {
      const dist = distanceInMeters(userLoc.lat, userLoc.lng, GYM_LOCATION.lat, GYM_LOCATION.lng);
      console.log(`📍 Distance from gym: ${dist.toFixed(2)}m`);

      if (dist <= GEOFENCE_RADIUS) {
        statusMsg.textContent = `📍 Location verified (${userLoc.lat.toFixed(5)}, ${userLoc.lng.toFixed(5)})`;
        await sleep(2000);
        return { allowed: true, userLoc };
      } else {
        statusMsg.textContent = `❌ You are ${Math.round(dist)}m away from gym.`;
        await sleep(2000);
        return { allowed: false, userLoc };
      }
    } else {
      await sleep(2000);
      return { allowed: false, userLoc: null };
    }
  } catch (err) {
    console.error("Location error:", err);
    statusMsg.textContent = "❌ Error checking location.";
    await sleep(2000);
    return { allowed: false, userLoc: null };
  }
}

/* ---------------- Load Attendance ---------------- */
async function loadRecentAttendance(user) {
  try {
    const q = query(
      collection(db, "attendance"),
      where("uid", "==", user.uid),
      orderBy("createdAt", "desc"),
      limit(5)
    );
    const snap = await getDocs(q);

    attendanceTable.innerHTML = "";

    if (snap.empty) {
      attendanceTable.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-gray-400">No records yet</td></tr>`;
      updateClock(0);
      return null;
    }

    let latest = null;
    snap.docs.forEach((docSnap, idx) => {
      const d = docSnap.data();
      if (idx === 0) latest = { id: docSnap.id, data: d };

      const entry = safeToDate(d.entryTime);
      const exit = safeToDate(d.exitTime);
      let durationMinutes = 0;
      if (entry && exit) durationMinutes = Math.round((exit - entry) / 60000);

      const dateStr = d.date || (entry ? entry.toLocaleDateString([], { day: "2-digit", month: "short" }) : "-");
      const entryStr = entry ? entry.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-";
      const exitStr = exit ? exit.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-";

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="py-2 px-3">${dateStr}, ${entryStr}</td>
        <td class="py-2 px-3">${exitStr}</td>
        <td class="py-2 px-3">${Math.floor(durationMinutes/60)}h ${durationMinutes%60}m</td>
      `;
      attendanceTable.appendChild(tr);
    });

    if (latest) {
      const entry = safeToDate(latest.data.entryTime);
      const exit = safeToDate(latest.data.exitTime);
      const diff = (entry && exit) ? Math.round((exit - entry) / 60000) : 0;
      updateClock(diff);
    } else updateClock(0);

    return latest;
  } catch (err) {
    console.error("Error loading attendance:", err);
    attendanceTable.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-red-400">Error loading history</td></tr>`;
    updateClock(0);
    return null;
  }
}

/* ---------------- Button State ---------------- */
async function updateButtonState(user) {
  const latest = await loadRecentAttendance(user);
  if (!latest) {
    entryBtn.style.display = "inline-flex";
    exitBtn.style.display = "none";
    return;
  }

  const hasEntry = !!latest.data.entryTime;
  const hasExit = !!latest.data.exitTime;

  if (hasEntry && !hasExit) {
    entryBtn.style.display = "none";
    exitBtn.style.display = "inline-flex";
  } else {
    entryBtn.style.display = "inline-flex";
    exitBtn.style.display = "none";
  }
}

/* ---------------- Mark Entry ---------------- */
async function markEntry(user) {
  try {
    statusMsg.textContent = "Marking entry...";
    const { allowed, userLoc } = await verifyGymLocation();
    if (!allowed) return;

    const memberSnap = await getDoc(doc(db, "member", user.uid));
    const fullName = memberSnap.exists() ? memberSnap.data().fullName : "Unknown";

    const today = new Date();
    const dateStr = today.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });

    await addDoc(collection(db, "attendance"), {
      uid: user.uid,
      email: user.email || null,
      name: fullName,
      date: dateStr,
      entryTime: serverTimestamp(),
      exitTime: null,
      location: userLoc || null,
      createdAt: serverTimestamp()
    });

    statusMsg.textContent = "✅ Entry recorded";
    await sleep(2000);
    await updateButtonState(user);
  } catch (err) {
    console.error("markEntry error:", err);
    statusMsg.textContent = "❌ Error recording entry";
  }
}

/* ---------------- Mark Exit ---------------- */
async function markExit(user) {
  try {
    statusMsg.textContent = "Marking exit...";
    const { allowed, userLoc } = await verifyGymLocation();
    if (!allowed) return;

    const q = query(
      collection(db, "attendance"),
      where("uid", "==", user.uid),
      where("exitTime", "==", null),
      orderBy("createdAt", "desc"),
      limit(1)
    );
    const snap = await getDocs(q);

    if (!snap.empty) {
      await updateDoc(snap.docs[0].ref, { exitTime: serverTimestamp(), exitLocation: userLoc || null });
      statusMsg.textContent = "✅ Exit recorded";
    } else {
      await addDoc(collection(db, "attendance"), {
        uid: user.uid,
        email: user.email || null,
        entryTime: null,
        exitTime: serverTimestamp(),
        exitLocation: userLoc || null,
        createdAt: serverTimestamp()
      });
      statusMsg.textContent = "✅ Exit recorded (no open entry found)";
    }

    await sleep(2000);
    await updateButtonState(user);
  } catch (err) {
    console.error("markExit error:", err);
    statusMsg.textContent = "❌ Error recording exit";
  }
}

/* ---------------- Auth State ---------------- */
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }

  welcomeMsg.textContent = `Welcome, ${user.email || "User"}`;
  statusMsg.textContent = "Checking location...";

  // Always show location status on login
  await verifyGymLocation();

  statusMsg.textContent = "Loading attendance...";
  await updateButtonState(user);
  statusMsg.textContent = "Ready";
});

/* ---------------- UI Listeners ---------------- */
logoutBtn.addEventListener("click", async () => {
  try {
    await signOut(auth);
    window.location.href = "login.html";
  } catch (err) {
    console.error("Logout failed:", err);
  }
});

entryBtn.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) return alert("Not signed in");
  await markEntry(user);
});

exitBtn.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) return alert("Not signed in");
  await markExit(user);
});
