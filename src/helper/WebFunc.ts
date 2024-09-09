import { isIOS } from "./Math";

export function fullScreen(element: HTMLElement = document.body) {
	if (element.requestFullscreen) {
		element.requestFullscreen();
		//@ts-ignore
	} else if (element.webkitrequestFullscreen) {
		//@ts-ignore
		element.webkitRequestFullscreen();
		//@ts-ignore
	} else if (element.mozRequestFullscreen) {
		//@ts-ignore
		element.mozRequestFullScreen();
	}
}

export function fullScreenCancel() {
	//@ts-ignore
	if (document.requestFullscreen) {
		//@ts-ignore
		document.requestFullscreen();
		//@ts-ignore
	} else if (document.webkitRequestFullscreen) {
		//@ts-ignore
		document.webkitRequestFullscreen();
		//@ts-ignore
	} else if (document.mozRequestFullscreen) {
		//@ts-ignore
		document.mozRequestFullScreen();
	}
}

export function openLink(_link) {
	if (isIOS) {
		window.location.assign(_link)
	} else {
		// window.open(_link, "_system")
		window.open(_link, "_blank")
	}
}

export function createElementFromHTML(htmlString: string): HTMLElement {
    const div = document.createElement('div');
    div.innerHTML = htmlString.trim();

    // Возвращаем первый дочерний элемент, так как innerHTML может содержать несколько корневых элементов
    return div.firstChild as HTMLElement;
}

export function extractUppercaseLetters(inputString: string): string {
    return inputString.replace(/[^A-Z]/g, '');
}
