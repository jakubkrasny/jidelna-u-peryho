/* v40: plátno průchodu drží pin, dock se během filmu schová. */
(function () {
  var html = document.documentElement;
  var ticking = 0;

  function busyNow() {
    var vh = window.innerHeight;
    var nodes = document.querySelectorAll("#listek, .outro, .foot");
    for (var i = 0; i < nodes.length; i += 1) {
      var box = nodes[i].getBoundingClientRect();
      if (box.height > 0 && box.top < vh && box.bottom > 0) return true;
    }
    return false;
  }

  function sync() {
    ticking = 0;
    var pin = document.querySelector(".fly__pin");
    var canvas = document.querySelector("canvas.scene");
    if (!pin) {
      html.classList.remove("in-walk", "after-walk", "dock-busy");
      if (canvas) {
        canvas.style.transform = "";
        canvas.style.clipPath = "";
      }
      return;
    }

    var rect = pin.getBoundingClientRect();
    var vh = window.innerHeight;
    var pinOnScreen = rect.bottom > 1 && rect.top < vh - 1;
    html.classList.toggle("in-walk", pinOnScreen);
    html.classList.toggle("after-walk", rect.bottom <= 1);
    html.classList.toggle("dock-busy", busyNow());

    if (!canvas) return;

    /* Renderer already shifts the film with the pin (viewport + scissor).
       Translating the canvas as well doubles the motion and leaves a black band. */
    canvas.style.transform = "none";

    var box = canvas.getBoundingClientRect();
    var topClip = Math.max(0, rect.top - box.top);
    var bottomClip = Math.max(0, box.bottom - rect.bottom);
    var leftClip = Math.max(0, rect.left - box.left);
    var rightClip = Math.max(0, box.right - rect.right);
    canvas.style.clipPath =
      topClip > 0.5 || bottomClip > 0.5 || leftClip > 0.5 || rightClip > 0.5
        ? "inset(" +
          topClip +
          "px " +
          rightClip +
          "px " +
          bottomClip +
          "px " +
          leftClip +
          "px)"
        : "none";
  }

  function requestSync() {
    if (ticking) return;
    ticking = requestAnimationFrame(sync);
  }

  window.addEventListener("scroll", requestSync, { passive: true });
  window.addEventListener("resize", requestSync);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", requestSync);
    window.visualViewport.addEventListener("scroll", requestSync);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync);
  else sync();
  window.addEventListener("load", sync);
})();
