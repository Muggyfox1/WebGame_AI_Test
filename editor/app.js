      import Editor from "./editor.js";

      const editor = new Editor();
      editor.init();
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
