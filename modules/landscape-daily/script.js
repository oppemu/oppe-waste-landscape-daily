async function compressImageToUnder1MB(file, maxBytes = 1024 * 1024) {
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = dataUrl;
    });

    const maxDim = 1600;
    let scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    let quality = 0.82;
    let blob = null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < 8; i++) {
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= maxBytes) break;

        if (quality > 0.35) {
            quality -= 0.1;
        } else {
            scale *= 0.8;
        }
    }

    const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1]);
        r.onerror = reject;
        r.readAsDataURL(blob);
    });

    return {
        fileName: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        mimeType: "image/jpeg",
        base64,
        sizeKB: Math.round((blob ? blob.size : 0) / 1024)
    };
}

document.addEventListener("DOMContentLoaded", () => {
    const workDetails = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.WORK_DETAILS))
        ? CONFIG.WORK_DETAILS
        : [];
    const locations = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.LOCATIONS))
        ? CONFIG.LOCATIONS
        : [];
    const staffList = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.STAFF_LIST))
        ? CONFIG.STAFF_LIST
        : [];
    const maxImageBytes = (typeof CONFIG !== "undefined" && CONFIG.MAX_IMAGE_BYTES)
        ? CONFIG.MAX_IMAGE_BYTES
        : 1024 * 1024;

    const form = document.getElementById("landscapeReportForm");
    const submitBtn = document.getElementById("submitBtn");
    const successPopup = document.getElementById("successPopup");

    const coworkerPopup = document.getElementById("coworkerPopup");
    const coworkerPopupTitle = document.getElementById("coworkerPopupTitle");
    const coworkerSearchInput = document.getElementById("coworkerSearchInput");
    const coworkerOptionList = document.getElementById("coworkerOptionList");
    const confirmCoworkerBtn = document.getElementById("confirmCoworkerBtn");

    const workDateInput = document.getElementById("workDate");
    workDateInput.valueAsDate = new Date();

    const workerNameInput = document.getElementById("workerName");
    const workerNameDropdown = document.getElementById("workerNameDropdown");

    const supervisorToggleBtn = document.getElementById("supervisorToggleBtn");
    const supervisorBody = document.getElementById("supervisorBody");
    const supervisorChevron = document.getElementById("supervisorChevron");
    const supervisorNameInput = document.getElementById("supervisorName");
    const supervisorDropdown = document.getElementById("supervisorDropdown");
    const supWorkDetailInput = document.getElementById("supWorkDetail");
    const supLocationInput = document.getElementById("supLocation");
    const supLocationDropdown = document.getElementById("supLocationDropdown");
    const supDeadTreeTypeInput = document.getElementById("supDeadTreeType");
    const supDeadTreeCountInput = document.getElementById("supDeadTreeCount");

    const workItemsContainer = document.getElementById("workItemsContainer");
    let submitDelayTimer = null;
    let activeCoworkerState = null;
    let activeCoworkerDisplayInput = null;
    let tempCoworkerSelection = [];
    let isSupervisorOpen = false;

    const itemStates = [1, 2, 3, 4, 5].map((index) => ({
        index,
        isOpen: index === 1,
        selectedDetail: "",
        otherDetailText: "",
        location: "",
        coworkers: [],
        compressedPhoto: null
    }));

    function syncAccordionPanels() {
        const cards = workItemsContainer.querySelectorAll(".accordion-card");
        cards.forEach((card, idx) => {
            const st = itemStates[idx];
            if (!st) return;
            const bodyEl = card.querySelector(".accordion-body");
            const chevEl = card.querySelector(".accordion-chevron");
            if (bodyEl) bodyEl.classList.toggle("hidden", !st.isOpen);
            if (chevEl) chevEl.classList.toggle("open", st.isOpen);
        });

        supervisorBody.classList.toggle("hidden", !isSupervisorOpen);
        supervisorChevron.classList.toggle("open", isSupervisorOpen);
    }

    function renderCoworkerPopupList(filterText = "") {
        const q = (filterText || "").trim().toLowerCase();
        const filtered = q
            ? staffList.filter((name) => {
                const clean = name.replace(/^(นาย|นางสาว|นาง)/, "").toLowerCase();
                return name.toLowerCase().includes(q) || clean.includes(q);
            })
            : staffList;

        coworkerOptionList.innerHTML = "";
        filtered.forEach((person) => {
            const lbl = document.createElement("label");
            lbl.className = "option-card";

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.value = person;
            cb.checked = tempCoworkerSelection.includes(person);

            cb.addEventListener("change", () => {
                if (cb.checked) {
                    if (!tempCoworkerSelection.includes(person)) {
                        tempCoworkerSelection.push(person);
                    }
                } else {
                    tempCoworkerSelection = tempCoworkerSelection.filter((p) => p !== person);
                }
            });

            const span = document.createElement("span");
            span.textContent = person;

            lbl.appendChild(cb);
            lbl.appendChild(span);
            coworkerOptionList.appendChild(lbl);
        });
    }

    function openCoworkerPopup(state, displayInputEl) {
        activeCoworkerState = state;
        activeCoworkerDisplayInput = displayInputEl;
        tempCoworkerSelection = [...state.coworkers];
        coworkerPopupTitle.textContent = `เลือกผู้ปฏิบัติงานร่วม (รายการที่ ${state.index})`;
        coworkerSearchInput.value = "";
        renderCoworkerPopupList("");
        coworkerPopup.classList.remove("hidden");
        coworkerSearchInput.focus();
    }

    coworkerSearchInput.addEventListener("input", function () {
        renderCoworkerPopupList(this.value);
    });

    confirmCoworkerBtn.addEventListener("click", () => {
        if (activeCoworkerState) {
            activeCoworkerState.coworkers = [...tempCoworkerSelection];
        }
        if (activeCoworkerDisplayInput) {
            activeCoworkerDisplayInput.value = tempCoworkerSelection.join(", ");
        }
        coworkerPopup.classList.add("hidden");
    });

    coworkerPopup.addEventListener("click", (e) => {
        if (e.target === coworkerPopup) {
            coworkerPopup.classList.add("hidden");
        }
    });

    function attachAutocomplete(inputEl, dropdownEl, listItems, isNameList) {
        function render(queryText) {
            const q = (queryText || "").trim().toLowerCase();
            const matches = q
                ? listItems.filter((item) => {
                    if (isNameList) {
                        const clean = item.replace(/^(นาย|นางสาว|นาง)/, "").toLowerCase();
                        return item.toLowerCase().startsWith(q) || clean.startsWith(q);
                    }
                    return item.toLowerCase().includes(q);
                })
                : listItems;

            dropdownEl.innerHTML = "";
            if (!matches.length) {
                dropdownEl.classList.add("hidden");
                return;
            }

            matches.forEach((val) => {
                const div = document.createElement("div");
                div.className = "autocomplete-item";
                div.textContent = val;
                div.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    inputEl.value = val;
                    dropdownEl.classList.add("hidden");
                    inputEl.dispatchEvent(new Event("change"));
                });
                dropdownEl.appendChild(div);
            });
            dropdownEl.classList.remove("hidden");
        }

        inputEl.addEventListener("focus", () => render(inputEl.value));
        inputEl.addEventListener("input", function () {
            render(this.value);
        });
    }

    attachAutocomplete(workerNameInput, workerNameDropdown, staffList, true);
    attachAutocomplete(supervisorNameInput, supervisorDropdown, staffList, true);
    attachAutocomplete(supLocationInput, supLocationDropdown, locations, false);

    document.addEventListener("click", (e) => {
        if (!workerNameInput.contains(e.target) && !workerNameDropdown.contains(e.target)) {
            workerNameDropdown.classList.add("hidden");
        }
        if (!supervisorNameInput.contains(e.target) && !supervisorDropdown.contains(e.target)) {
            supervisorDropdown.classList.add("hidden");
        }
        if (!supLocationInput.contains(e.target) && !supLocationDropdown.contains(e.target)) {
            supLocationDropdown.classList.add("hidden");
        }
    });

    supervisorToggleBtn.addEventListener("click", () => {
        const willOpen = !isSupervisorOpen;
        itemStates.forEach((s) => {
            s.isOpen = false;
        });
        isSupervisorOpen = willOpen;
        syncAccordionPanels();
    });

    function buildWorkItemsUI() {
        workItemsContainer.innerHTML = "";

        itemStates.forEach((state) => {
            const card = document.createElement("div");
            card.className = "card accordion-card";

            const hasAnyInput = Boolean(
                state.selectedDetail ||
                state.otherDetailText.trim() ||
                state.location.trim() ||
                state.coworkers.length ||
                state.compressedPhoto
            );

            const headerBtn = document.createElement("button");
            headerBtn.type = "button";
            headerBtn.className = "accordion-header";
            headerBtn.innerHTML = `
                <span class="accordion-left">
                    <span class="accordion-badge ${hasAnyInput ? "filled" : ""}">${state.index}</span>
                    <span class="accordion-title">รายการงานที่ ${state.index}</span>
                </span>
                <span class="accordion-right">
                    <span class="accordion-status">${hasAnyInput ? "กรอกแล้ว" : "ยังไม่ได้กรอก"}</span>
                    <span class="accordion-chevron ${state.isOpen ? "open" : ""}">⌄</span>
                </span>
            `;

            const bodyDiv = document.createElement("div");
            bodyDiv.className = "accordion-body" + (state.isOpen ? "" : " hidden");

            headerBtn.addEventListener("click", () => {
                const willOpen = !state.isOpen;
                itemStates.forEach((s) => {
                    s.isOpen = (s.index === state.index) ? willOpen : false;
                });
                if (willOpen) {
                    isSupervisorOpen = false;
                }
                syncAccordionPanels();
            });

            // 1. รายละเอียดการปฏิบัติงาน
            const detailGroup = document.createElement("div");
            detailGroup.className = "form-group";
            detailGroup.innerHTML = `<label>${state.index}. รายละเอียดการปฏิบัติงาน</label>`;

            const taskGrid = document.createElement("div");
            taskGrid.className = "task-grid";

            const otherInput = document.createElement("input");
            otherInput.type = "text";
            otherInput.className = "other-task-input" + (state.selectedDetail === "อื่นๆ" ? "" : " hidden");
            otherInput.placeholder = "ระบุรายละเอียดงานอื่นๆ";
            otherInput.value = state.otherDetailText;
            otherInput.addEventListener("input", function () {
                state.otherDetailText = this.value;
            });

            workDetails.forEach((taskText) => {
                const btn = document.createElement("button");
                btn.type = "button";
                const active = state.selectedDetail === taskText;
                btn.className = "task-btn" + (active ? " active" : "");
                btn.textContent = taskText;
                btn.addEventListener("click", () => {
                    state.selectedDetail = (state.selectedDetail === taskText) ? "" : taskText;
                    taskGrid.querySelectorAll(".task-btn").forEach((b) => {
                        b.classList.toggle("active", b.textContent === state.selectedDetail);
                    });
                    if (state.selectedDetail === "อื่นๆ") {
                        otherInput.classList.remove("hidden");
                        otherInput.focus();
                    } else {
                        otherInput.classList.add("hidden");
                        otherInput.value = "";
                        state.otherDetailText = "";
                    }
                });
                taskGrid.appendChild(btn);
            });

            detailGroup.appendChild(taskGrid);
            detailGroup.appendChild(otherInput);
            bodyDiv.appendChild(detailGroup);

            // 2. สถานที่ + รูปภาพ
            const locPhotoRow = document.createElement("div");
            locPhotoRow.className = "two-col-row";

            const locGroup = document.createElement("div");
            locGroup.className = "form-group autocomplete-container";
            locGroup.innerHTML = `<label for="locInput_${state.index}">สถานที่ ที่ ${state.index}</label>`;

            const locInput = document.createElement("input");
            locInput.type = "text";
            locInput.id = `locInput_${state.index}`;
            locInput.placeholder = "พิมพ์เพื่อค้นหาสถานที่";
            locInput.value = state.location;

            const locDropdown = document.createElement("div");
            locDropdown.className = "autocomplete-dropdown hidden";

            locInput.addEventListener("input", function () {
                state.location = this.value;
            });
            locInput.addEventListener("change", function () {
                state.location = this.value;
            });
            attachAutocomplete(locInput, locDropdown, locations, false);

            document.addEventListener("click", (e) => {
                if (!locInput.contains(e.target) && !locDropdown.contains(e.target)) {
                    locDropdown.classList.add("hidden");
                }
            });

            locGroup.appendChild(locInput);
            locGroup.appendChild(locDropdown);

            const photoGroup = document.createElement("div");
            photoGroup.className = "form-group";
            photoGroup.innerHTML = `<label for="photoInput_${state.index}">รูปภาพ</label>`;

            const uploadBox = document.createElement("div");
            uploadBox.className = "file-upload-box";

            const fileInput = document.createElement("input");
            fileInput.type = "file";
            fileInput.id = `photoInput_${state.index}`;
            fileInput.accept = "image/*";
            fileInput.className = "file-input-hidden";

            const fileBtn = document.createElement("label");
            fileBtn.htmlFor = `photoInput_${state.index}`;
            fileBtn.className = "file-upload-btn";
            fileBtn.textContent = "เลือกไฟล์";

            const fileNameSpan = document.createElement("span");
            fileNameSpan.className = "file-name-text";
            fileNameSpan.textContent = state.compressedPhoto ? state.compressedPhoto.fileName : "ไม่ได้เลือกไฟล์ใด";

            const statusDiv = document.createElement("div");
            statusDiv.className = "image-status";
            statusDiv.textContent = state.compressedPhoto
                ? `แนบแล้ว (${state.compressedPhoto.sizeKB} KB)`
                : "";

            fileInput.addEventListener("change", async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) {
                    state.compressedPhoto = null;
                    fileNameSpan.textContent = "ไม่ได้เลือกไฟล์ใด";
                    statusDiv.textContent = "";
                    return;
                }
                fileNameSpan.textContent = file.name;
                statusDiv.textContent = "กำลังเตรียมรูปภาพ...";
                state.compressedPhoto = await compressImageToUnder1MB(file, maxImageBytes);
                statusDiv.textContent = `แนบแล้ว (${state.compressedPhoto.sizeKB} KB)`;
            });

            uploadBox.appendChild(fileInput);
            uploadBox.appendChild(fileBtn);
            uploadBox.appendChild(fileNameSpan);
            photoGroup.appendChild(uploadBox);
            photoGroup.appendChild(statusDiv);

            locPhotoRow.appendChild(locGroup);
            locPhotoRow.appendChild(photoGroup);
            bodyDiv.appendChild(locPhotoRow);

            // 3. ผู้ปฏิบัติงานร่วม (กดแล้วเปิด Popup เลือกได้หลายคน)
            const coGroup = document.createElement("div");
            coGroup.className = "form-group";
            coGroup.style.marginBottom = "0";
            coGroup.innerHTML = `<label for="coInput_${state.index}">ชื่อผู้ปฏิบัติงานร่วม</label>`;

            const coInput = document.createElement("input");
            coInput.type = "text";
            coInput.id = `coInput_${state.index}`;
            coInput.readOnly = true;
            coInput.placeholder = "กดเพื่อเลือกผู้ปฏิบัติงานร่วม";
            coInput.value = state.coworkers.join(", ");
            coInput.addEventListener("click", () => {
                openCoworkerPopup(state, coInput);
            });

            coGroup.appendChild(coInput);
            bodyDiv.appendChild(coGroup);

            card.appendChild(headerBtn);
            card.appendChild(bodyDiv);
            workItemsContainer.appendChild(card);
        });
    }

    buildWorkItemsUI();

    const cachedWorker = localStorage.getItem("cached_landscape_worker");
    if (cachedWorker) {
        workerNameInput.value = cachedWorker;
    }

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (submitBtn.disabled) return;

        submitBtn.disabled = true;
        submitBtn.textContent = "กำลังส่ง...";

        const workerVal = workerNameInput.value.trim();
        if (workerVal) {
            localStorage.setItem("cached_landscape_worker", workerVal);
        }

        const payload = new URLSearchParams();
        payload.append("workDate", workDateInput.value || "");
        payload.append("workerName", workerVal);
        payload.append("supervisorName", supervisorNameInput.value.trim());
        payload.append("supWorkDetail", supWorkDetailInput.value.trim());
        payload.append("supLocation", supLocationInput.value.trim());
        payload.append("supDeadTreeType", supDeadTreeTypeInput.value.trim());
        payload.append("supDeadTreeCount", supDeadTreeCountInput.value.trim());

        itemStates.forEach((st) => {
            const finalDetail = st.selectedDetail === "อื่นๆ"
                ? (st.otherDetailText.trim() || "อื่นๆ")
                : st.selectedDetail;
            payload.append(`detail${st.index}`, finalDetail);
            payload.append(`location${st.index}`, st.location.trim());
            payload.append(`coworkers${st.index}`, st.coworkers.join(", "));

            if (st.compressedPhoto && st.compressedPhoto.base64) {
                payload.append(`imageName${st.index}`, st.compressedPhoto.fileName);
                payload.append(`mimeType${st.index}`, st.compressedPhoto.mimeType);
                payload.append(`imageBase64${st.index}`, st.compressedPhoto.base64);
            }
        });

        if (typeof CONFIG !== "undefined" && CONFIG.WEB_APP_URL && CONFIG.WEB_APP_URL !== "ใส่_URL_ของ_APPS_SCRIPT_รายงานประจำวันภูมิทัศน์_ที่นี่") {
            fetch(CONFIG.WEB_APP_URL, {
                method: "POST",
                body: payload,
                mode: "no-cors"
            }).catch((err) => console.error("Background send error:", err));
        }

        if (submitDelayTimer) clearTimeout(submitDelayTimer);
        submitDelayTimer = setTimeout(() => {
            submitBtn.textContent = "บันทึกแล้ว";
            successPopup.classList.remove("hidden");
        }, 3000);
    });

    successPopup.addEventListener("click", function (e) {
        if (e.target === successPopup || e.target.closest(".popup-content")) {
            successPopup.classList.add("hidden");
            form.reset();
            workDateInput.valueAsDate = new Date();

            itemStates.forEach((st, idx) => {
                st.isOpen = idx === 0;
                st.selectedDetail = "";
                st.otherDetailText = "";
                st.location = "";
                st.coworkers = [];
                st.compressedPhoto = null;
            });

            isSupervisorOpen = false;
            buildWorkItemsUI();
            syncAccordionPanels();

            const savedWorker = localStorage.getItem("cached_landscape_worker");
            workerNameInput.value = savedWorker || "";

            submitBtn.disabled = false;
            submitBtn.textContent = "บันทึกข้อมูล";
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    });
});