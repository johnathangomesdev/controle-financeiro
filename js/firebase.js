import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

// Config pública do Firebase (não é segredo — a proteção real são as regras do Firestore).
const firebaseConfig = {
  apiKey: "AIzaSyACMlPGT7XThqoQCOCtYLawtaImDo3f3sQ",
  authDomain: "controlefinanceiro-e7216.firebaseapp.com",
  projectId: "controlefinanceiro-e7216",
  storageBucket: "controlefinanceiro-e7216.appspot.com",
  messagingSenderId: "1050411702051",
  appId: "1:1050411702051:web:b18599c374865d050d1e96"
};

export const db = getFirestore(initializeApp(firebaseConfig));
export const COL = "movimentacoes";
export { collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch };
