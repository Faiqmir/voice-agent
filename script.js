const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const statusBadge = document.getElementById('status-badge');
const orb = document.getElementById('orb');
const waves = document.getElementById('waves');
const captionText = document.getElementById('caption-text');
const apiKeyInput = document.getElementById('api-key-input');

// Configuration
const SYSTEM_PROMPT = "You are a helpful, witty, and concise voice assistant. Keep your responses short and conversational (under 2 sentences if possible). Do not use markdown or emojis, just plain text.";

// State
let isListening = false;
let isSpeaking = false;
let recognition;
let synth = window.speechSynthesis;

// Load Saved Key
const savedKey = localStorage.getItem('groq_api_key');
if (savedKey) apiKeyInput.value = savedKey;

// Save Key on Change
apiKeyInput.addEventListener('change', () => {
    localStorage.setItem('groq_api_key', apiKeyInput.value.trim());
});

// Setup Speech Recognition
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.continuous = true; // Keep listening for interruption
    recognition.interimResults = true; // Faster detection for barge-in
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        isListening = true;
        updateStatus(isSpeaking ? 'Speaking (Listening...)' : 'Listening...', isSpeaking ? 'active' : 'active');
        if (!isSpeaking) setOrbState('listening');
    };

    recognition.onend = () => {
        isListening = false;
        // Auto-restart if we are still in "conversation mode" (Start button is hidden)
        // and we are not explicitly stopping.
        if (startBtn.classList.contains('hidden')) {
            console.log("Recognition ended, restarting...");
            try { recognition.start(); } catch (e) { }
        } else {
            setOrbState('idle');
            updateStatus('Idle', '');
        }
    };

    recognition.onresult = async (event) => {
        // Handle Barge-in
        if (isSpeaking) {
            console.log("Interruption detected!");
            synth.cancel();
            isSpeaking = false;
            updateStatus('Interrupted!', 'active');
            setOrbState('thinking');
        }

        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
                finalTranscript += event.results[i][0].transcript;
            }
        }

        if (finalTranscript) {
            console.log('User said:', finalTranscript);
            captionText.textContent = `You: "${finalTranscript}"`;

            // We got a full command, process it.
            // Note: Recognition stays running because continuous=true
            await processInput(finalTranscript);
        }
    };

    recognition.onerror = (event) => {
        console.error('Speech error:', event.error);
        if (event.error === 'not-allowed') {
            alert("Microphone access blocked. Please allow permissions.");
            stopConversation();
        }
        // Ignore 'no-speech' errors as we expect silence sometimes
    };

} else {
    alert("Your browser does not support Web Speech API. Please use Chrome.");
}

async function processInput(text) {
    // Avoid re-triggering if we are just hearing ourselves (simple debouncing or check could go here)
    // For now, rely on headphones.

    updateStatus('Thinking...', 'processing');
    setOrbState('thinking'); // Pulse slow

    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) {
        alert("Please enter a Groq API Key first!");
        stopConversation();
        return;
    }

    try {
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                messages: [
                    { role: "system", content: SYSTEM_PROMPT },
                    { role: "user", content: text }
                ],
                model: "llama-3.1-8b-instant",
                temperature: 0.7,
                max_tokens: 150
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const aiText = data.choices[0].message.content;
        console.log('AI said:', aiText);
        captionText.textContent = aiText;

        speak(aiText);

    } catch (err) {
        console.error("Groq Error:", err);
        captionText.textContent = "Error: " + err.message;
        // stopConversation(); // Don't stop, let them try again
    }
}

function speak(text) {
    if (synth.speaking) synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = 1;
    utterance.rate = 1.1;

    utterance.onstart = () => {
        isSpeaking = true;
        updateStatus('Speaking...', 'active');
        setOrbState('speaking');
        // IMPORTANT: We do NOT stop recognition here. We keep listening.
    };

    utterance.onend = () => {
        isSpeaking = false;
        setOrbState('listening');
        updateStatus('Listening...', 'active');
    };

    utterance.onerror = (e) => {
        console.error("TTS Error:", e);
        if (e.error !== 'interrupted') {
            isSpeaking = false;
        }
    };

    synth.speak(utterance);
}

function startConversation() {
    if (!recognition) return;
    startBtn.classList.add('hidden');
    stopBtn.classList.remove('hidden');
    try {
        recognition.start();
    } catch (e) {
        console.error(e);
    }
}

function stopConversation() {
    startBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
    if (recognition) recognition.stop();
    if (synth) synth.cancel();
    updateStatus('Ready', '');
    setOrbState('idle');
    captionText.textContent = "Conversation ended/stopped";
}

// UI Helpers
function updateStatus(text, className) {
    statusBadge.textContent = text;
    statusBadge.className = `status-badge ${className}`;
}

function setOrbState(state) {
    orb.className = `orb ${state}`;
    if (state === 'speaking') {
        waves.classList.add('active');
    } else {
        waves.classList.remove('active');
    }
}

// Event Listeners
startBtn.addEventListener('click', startConversation);
stopBtn.addEventListener('click', stopConversation);
