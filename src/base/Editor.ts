import * as THREE from 'three';
import { AmbientLight, Camera, Clock, Color, Euler, Group, Light, OrthographicCamera, PerspectiveCamera, Scene, SpotLight, Vector2, Vector3 } from "three";
import { Editor } from './../../../libs/three.js/editor/js/Editor.js';
import { Viewport } from './../../../libs/three.js/editor/js/Viewport.js';
import { Toolbar } from './../../../libs/three.js/editor/js/Toolbar.js';
import { Script } from './../../../libs/three.js/editor/js/Script.js';
import { Player } from './../../../libs/three.js/editor/js/Player.js';
import { Sidebar } from './../../../libs/three.js/editor/js/Sidebar.js';
import { Menubar } from './../../../libs/three.js/editor/js/Menubar.js';
import { Resizer } from './../../../libs/three.js/editor/js/Resizer.js';
import { VRButton } from './../../../libs/three.js/examples/jsm/webxr/VRButton.js';

export function initEditor(scene: THREE.Scene, camera: THREE.Camera, renderCb) {

    //@ts-ignore
    Number.prototype.format = function () {

        return this.toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1,');

    };

    const editor = new Editor(scene, camera);

    //@ts-ignore
    window.THREE = THREE;
    //@ts-ignore
    window.editor = editor; // Expose editor to Console
    //@ts-ignore
    window.VRButton = VRButton; // Expose VRButton to APP Scripts

    const viewport = new Viewport(editor, renderCb);
    document.body.appendChild(viewport.dom);

    const toolbar = new Toolbar(editor);
    document.body.appendChild(toolbar.dom);


    const script = new Script(editor);
    document.body.appendChild(script.dom);

    const player = new Player(editor);
    document.body.appendChild(player.dom);

    const sidebar = new Sidebar(editor);
    document.body.appendChild(sidebar.dom);

    const menubar = new Menubar(editor);
    document.body.appendChild(menubar.dom);

    const resizer = new Resizer(editor);
    document.body.appendChild(resizer.dom);


    //
    editor.storage.init(function () {

        editor.storage.clear();
        
        editor.storage.get(function (state) {

            if (isLoadingFromHash) return;

            if (state !== undefined) {

                editor.fromJSON(state);

            }

            const selected = editor.config.getKey('selected');

            if (selected !== undefined) {

                editor.selectByUuid(selected);

            }

        });

        //

        let timeout;

        function saveState() {

            if (editor.config.getKey('autosave') === false) {

                return;

            }

            clearTimeout(timeout);

            timeout = setTimeout(function () {

                editor.signals.savingStarted.dispatch();

                timeout = setTimeout(function () {

                    editor.storage.set(editor.toJSON());

                    editor.signals.savingFinished.dispatch();

                }, 100);

            }, 1000);

        }

        const signals = editor.signals;

        signals.geometryChanged.add(saveState);
        signals.objectAdded.add(saveState);
        signals.objectChanged.add(saveState);
        signals.objectRemoved.add(saveState);
        signals.materialChanged.add(saveState);
        signals.sceneBackgroundChanged.add(saveState);
        signals.sceneEnvironmentChanged.add(saveState);
        signals.sceneFogChanged.add(saveState);
        signals.sceneGraphChanged.add(saveState);
        signals.scriptChanged.add(saveState);
        signals.historyChanged.add(saveState);

    });

    //

    let isLoadingFromHash = false;
    const hash = window.location.hash;

    if (hash.slice(1, 6) === 'file=') {

        const file = hash.slice(6);

        if (confirm('Any unsaved data will be lost. Are you sure?')) {

            const loader = new THREE.FileLoader();
            loader.crossOrigin = '';
            loader.load(file, function (text) {

                editor.clear();
                //@ts-ignore
                editor.fromJSON(JSON.parse(text));

            });

            isLoadingFromHash = true;

        }

    }


    // ServiceWorker
    /* 
    if ('serviceWorker' in navigator) {
    
        try {
    
            navigator.serviceWorker.register('sw.js');
    
        } catch (error) {
    
        }
    } */
    //
}