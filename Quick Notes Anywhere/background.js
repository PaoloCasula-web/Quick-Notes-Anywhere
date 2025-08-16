// Toggle from keyboard command
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-notes") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_NOTES" });
  }
});

// Toggle from toolbar icon click
chrome.action.onClicked.addListener((tab) => {
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_NOTES" });
});
