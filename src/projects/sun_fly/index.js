

import "./../styles/style.scss";
import Application from "./Application"

import * as THREE from 'three';

// setTimeout(() => {
  window.THREE = THREE;
// }, 1000)


window.application = new Application();

window.initAnimation = () => {
    
}



import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// const firebaseConfig = {
//   apiKey: "AIzaSyB9B-SabOBbhLxxOc04koWQXdPw9mJas-I",
//   authDomain: "mountains-sun.firebaseapp.com",
//   projectId: "mountains-sun",
//   storageBucket: "mountains-sun.appspot.com",
//   messagingSenderId: "496573136324",
//   appId: "1:496573136324:web:2cd6b62fa5a3ae47a23891",
//   measurementId: "G-JXE63P2TPR"
// };
// const app = initializeApp(firebaseConfig);


// Initialize Analytics and get a reference to the service
// const analytics = getAnalytics(app);
