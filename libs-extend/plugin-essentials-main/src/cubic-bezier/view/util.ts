export function waitToBeAddedToDom(
	elem: HTMLElement,
	callback: () => void,
): void {
	if (elem.isConnected) {
		callback();
		return;
	}

	const ob = new MutationObserver((ml) => {
		for (const m of ml) {
			if (m.type !== 'childList') {
				continue;
			}

			m.addedNodes.forEach((addedNode) => {
				if (
					addedNode !== elem &&
					!(addedNode instanceof Node && addedNode.contains(elem))
				) {
					return;
				}
				callback();
				ob.disconnect();
			});
		}
	});

	const doc = elem.ownerDocument;
	ob.observe(doc.body, {
		attributes: true,
		childList: true,
		subtree: true,
	});
}
