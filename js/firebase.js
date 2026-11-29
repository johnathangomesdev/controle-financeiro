import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import {
  initializeAuth, browserLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

// Config pública do Firebase (não é segredo — a proteção real são as regras do Firestore).
const firebaseConfig = {
  apiKey: "AIzaSyACMlPGT7XThqoQCOCtYLawtaImDo3f3sQ",
  authDomain: "controlefinanceiro-e7216.firebaseapp.com",
  projectId: "controlefinanceiro-e7216",
  storageBucket: "controlefinanceiro-e7216.appspot.com",
  messagingSenderId: "1050411702051",
  appId: "1:1050411702051:web:b18599c374865d050d1e96"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
// Sessão guardada em localStorage (não IndexedDB): mais fiável com bloqueadores de rastreamento.
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, browserSessionPersistence],
  popupRedirectResolver: browserPopupRedirectResolver
});
export const COL = "movimentacoes";

export async function entrarComGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    // Alguns telemóveis bloqueiam o popup: usa redirecionamento.
    if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
    } else {
      throw err;
    }
  }
}

export const sair = () => signOut(auth);
export { collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch, onAuthStateChanged };
