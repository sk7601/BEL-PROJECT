document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("login-modal");
  const wrapper = document.getElementById("page-wrapper");
  const modalTitle = document.getElementById("modal-title-type");
  const loginForm = document.getElementById("portalLoginForm");
  const errorDisplay = document.getElementById("login-error");

  if (!modal || !loginForm) return;

  let activeLoginScope = "";

  document.getElementById("user-login-btn")?.addEventListener("click", () => {
    openLoginModal("User");
  });

  document.getElementById("admin-login-btn")?.addEventListener("click", () => {
    openLoginModal("Admin");
  });

  document.getElementById("close-login-btn")?.addEventListener("click", () => {
    closeLoginModal();
  });

  window.openLoginModal = function (type) {
    activeLoginScope = type;
    modalTitle.textContent = type + " Secure";
    errorDisplay.style.display = "none";
    loginForm.reset();
    modal.classList.add("active");
    wrapper.classList.add("blurred");
  };

  window.closeLoginModal = function () {
    modal.classList.remove("active");
    wrapper.classList.remove("blurred");
  };

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const enteredUid = document.getElementById("userid").value.trim();
    const enteredPass = document.getElementById("password").value;

    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: enteredUid,
          password: enteredPass,
          portal: activeLoginScope.toLowerCase(),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        closeLoginModal();
        window.location.href = "/dashboard.html";
      } else {
        showLoginError(data.error?.message || "Authentication failed.");
      }
    } catch {
      showLoginError("Unable to connect to server. Please try again.");
    }
  });

  function showLoginError(msg) {
    errorDisplay.textContent = msg;
    errorDisplay.style.display = "block";
  }

  window.addEventListener("click", (event) => {
    if (event.target === modal) closeLoginModal();
  });

  fetch("/api/v1/auth/me", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data?.user) window.location.href = "/dashboard.html";
    })
    .catch(() => {});
});
