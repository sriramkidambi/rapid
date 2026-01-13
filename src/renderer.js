/**
 * Rapid Reader - RSVP Speed Reading Application
 * Core renderer with RSVP engine implementation
 */

class RSVPReader {
  constructor() {
    // State
    this.words = [];
    this.currentIndex = 0;
    this.isPlaying = false;
    this.baseWPM = 250;
    this.currentWPM = 250;
    this.mode = 'fixed'; // 'fixed' or 'progressive'
    this.intervalId = null;
    this.theme = 'system';
    this.fontSize = 'medium';

    // Progressive mode settings
    this.progressiveInterval = 100; // Increase every N words
    this.progressiveIncrement = 25; // Increase by N WPM
    this.progressiveMax = 1000; // Max WPM

    // DOM Elements
    this.elements = {
      welcomeState: document.getElementById('welcomeState'),
      readingState: document.getElementById('readingState'),
      controlsSection: document.getElementById('controlsSection'),
      wordDisplay: document.getElementById('wordDisplay'),
      progressFill: document.getElementById('progressFill'),
      progressText: document.getElementById('progressText'),
      wpmDisplay: document.getElementById('wpmDisplay'),
      playPauseBtn: document.getElementById('playPauseBtn'),
      playIcon: document.querySelector('.play-icon'),
      pauseIcon: document.querySelector('.pause-icon'),
      wpmSlider: document.getElementById('wpmSlider'),
      wpmValue: document.getElementById('wpmValue'),
      sliderFill: document.getElementById('sliderFill'),
      settingsPanel: document.getElementById('settingsPanel'),
      pasteModal: document.getElementById('pasteModal'),
      pasteArea: document.getElementById('pasteArea'),
      pasteWordCount: document.getElementById('pasteWordCount'),
    };

    this.init();
  }

  init() {
    this.bindEvents();
    this.initTheme();
    this.updateSliderFill();
  }

  bindEvents() {
    // File and paste buttons (welcome screen)
    document.getElementById('loadFileBtn').addEventListener('click', () => this.openFile());
    document.getElementById('pasteBtn').addEventListener('click', () => this.showPasteModal());

    // Playback controls
    this.elements.playPauseBtn.addEventListener('click', () => this.togglePlayPause());
    document.getElementById('restartBtn').addEventListener('click', () => this.restart());
    document.getElementById('skipBtn').addEventListener('click', () => this.skip(10));

    // WPM slider
    this.elements.wpmSlider.addEventListener('input', (e) => this.setWPM(parseInt(e.target.value)));

    // Mode toggle
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.setMode(e.target.dataset.mode));
    });

    // New text button
    document.getElementById('newTextBtn').addEventListener('click', () => this.showWelcome());

    // Settings panel
    document.querySelector('.settings-toggle').addEventListener('click', () => this.toggleSettings());
    document.getElementById('closeSettings').addEventListener('click', () => this.toggleSettings(false));

    // Theme buttons
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.setTheme(e.currentTarget.dataset.theme));
    });

    // Font size buttons
    document.querySelectorAll('.font-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.setFontSize(e.currentTarget.dataset.size));
    });

    // Progressive settings
    document.getElementById('progressiveInterval').addEventListener('change', (e) => {
      this.progressiveInterval = parseInt(e.target.value);
    });
    document.getElementById('progressiveIncrement').addEventListener('change', (e) => {
      this.progressiveIncrement = parseInt(e.target.value);
    });
    document.getElementById('progressiveMax').addEventListener('change', (e) => {
      this.progressiveMax = parseInt(e.target.value);
    });

    // Paste modal
    document.getElementById('closeModal').addEventListener('click', () => this.hidePasteModal());
    document.getElementById('cancelPaste').addEventListener('click', () => this.hidePasteModal());
    document.getElementById('confirmPaste').addEventListener('click', () => this.confirmPaste());
    this.elements.pasteArea.addEventListener('input', () => this.updatePasteWordCount());

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => this.handleKeydown(e));

    // Electron IPC listeners
    if (window.electronAPI) {
      window.electronAPI.onFileLoaded((data) => this.loadText(data.content, data.fileName));
      window.electronAPI.onClipboardPasted((content) => this.loadText(content, 'Clipboard'));
      window.electronAPI.onThemeChanged((theme) => {
        if (this.theme === 'system') {
          this.applyTheme(theme);
        }
      });
    }
  }

  // =====================================================
  // TEXT LOADING
  // =====================================================

  async openFile() {
    if (window.electronAPI) {
      await window.electronAPI.openFileDialog();
    }
  }

  loadText(text, source = 'Text') {
    // Parse text into words
    this.words = text
      .replace(/\r\n/g, '\n')
      .split(/\s+/)
      .filter(word => word.trim().length > 0);

    if (this.words.length === 0) {
      return;
    }

    this.currentIndex = 0;
    this.currentWPM = this.baseWPM;

    // Show reading state
    this.elements.welcomeState.classList.add('hidden');
    this.elements.readingState.classList.remove('hidden');
    this.elements.controlsSection.classList.remove('hidden');

    // Display first word
    this.displayWord(this.words[0]);
    this.updateProgress();
    this.updateWPMDisplay();

    // Hide paste modal if open
    this.hidePasteModal();
  }

  // =====================================================
  // RSVP ENGINE
  // =====================================================

  /**
   * Calculate Optimal Recognition Point (ORP)
   * The ORP is typically around 30-40% into the word
   * This is where the eye naturally focuses for fastest recognition
   */
  calculateORP(word) {
    const cleanWord = word.replace(/[^a-zA-Z]/g, '');
    const len = cleanWord.length;

    if (len <= 1) return 0;
    if (len <= 3) return 0;
    if (len <= 5) return 1;
    if (len <= 9) return 2;
    if (len <= 13) return 3;
    return 4;
  }

  /**
   * Display a word with ORP highlighting
   */
  displayWord(word) {
    if (!word) return;

    // Find ORP position in the original word (including punctuation)
    let letterCount = 0;
    let orpIndex = this.calculateORP(word);
    let actualOrpIndex = 0;

    for (let i = 0; i < word.length; i++) {
      if (/[a-zA-Z]/.test(word[i])) {
        if (letterCount === orpIndex) {
          actualOrpIndex = i;
          break;
        }
        letterCount++;
      }
    }

    // Split word around ORP
    const before = word.slice(0, actualOrpIndex);
    const focus = word[actualOrpIndex] || '';
    const after = word.slice(actualOrpIndex + 1);

    // Update DOM
    const display = this.elements.wordDisplay;
    display.querySelector('.word-before').textContent = before;
    display.querySelector('.word-focus').textContent = focus;
    display.querySelector('.word-after').textContent = after;
  }

  /**
   * Calculate delay for current word
   * Adds extra time for punctuation and long words
   */
  calculateDelay(word) {
    const baseDelay = 60000 / this.currentWPM;
    let multiplier = 1;

    // Extra time for punctuation
    if (/[.!?]$/.test(word)) {
      multiplier = 2.0; // Sentence end
    } else if (/[,;:]$/.test(word)) {
      multiplier = 1.4; // Clause break
    } else if (/[-—]$/.test(word)) {
      multiplier = 1.2; // Dash
    }

    // Extra time for long words
    const cleanLen = word.replace(/[^a-zA-Z]/g, '').length;
    if (cleanLen > 10) {
      multiplier *= 1.2;
    } else if (cleanLen > 7) {
      multiplier *= 1.1;
    }

    return baseDelay * multiplier;
  }

  /**
   * Advance to next word
   */
  nextWord() {
    this.currentIndex++;

    // Check if finished
    if (this.currentIndex >= this.words.length) {
      this.pause();
      this.currentIndex = this.words.length - 1;
      return;
    }

    // Progressive mode: increase WPM at intervals
    if (this.mode === 'progressive') {
      if (this.currentIndex % this.progressiveInterval === 0) {
        this.currentWPM = Math.min(
          this.currentWPM + this.progressiveIncrement,
          this.progressiveMax
        );
        this.updateWPMDisplay();
      }
    }

    // Display word and update progress
    this.displayWord(this.words[this.currentIndex]);
    this.updateProgress();

    // Schedule next word with variable delay
    const delay = this.calculateDelay(this.words[this.currentIndex]);
    this.intervalId = setTimeout(() => this.nextWord(), delay);
  }

  // =====================================================
  // PLAYBACK CONTROLS
  // =====================================================

  play() {
    if (this.words.length === 0) return;
    if (this.currentIndex >= this.words.length - 1) {
      this.restart();
    }

    this.isPlaying = true;
    this.updatePlayButton();

    // Start reading
    const delay = this.calculateDelay(this.words[this.currentIndex]);
    this.intervalId = setTimeout(() => this.nextWord(), delay);
  }

  pause() {
    this.isPlaying = false;
    this.updatePlayButton();

    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }
  }

  togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  restart() {
    this.pause();
    this.currentIndex = 0;
    this.currentWPM = this.baseWPM;
    this.displayWord(this.words[0]);
    this.updateProgress();
    this.updateWPMDisplay();
  }

  skip(count) {
    this.currentIndex = Math.min(this.currentIndex + count, this.words.length - 1);
    this.displayWord(this.words[this.currentIndex]);
    this.updateProgress();
  }

  // =====================================================
  // WPM CONTROL
  // =====================================================

  setWPM(wpm) {
    this.baseWPM = wpm;
    this.currentWPM = wpm;
    this.elements.wpmValue.textContent = wpm;
    this.updateSliderFill();
    this.updateWPMDisplay();
  }

  updateSliderFill() {
    const slider = this.elements.wpmSlider;
    const min = parseInt(slider.min);
    const max = parseInt(slider.max);
    const value = parseInt(slider.value);
    const percentage = ((value - min) / (max - min)) * 100;
    this.elements.sliderFill.style.width = `${percentage}%`;
  }

  updateWPMDisplay() {
    this.elements.wpmDisplay.textContent = `${this.currentWPM} WPM`;
  }

  // =====================================================
  // MODE CONTROL
  // =====================================================

  setMode(mode) {
    this.mode = mode;

    // Update UI
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    // Reset to base WPM when switching modes
    this.currentWPM = this.baseWPM;
    this.updateWPMDisplay();
  }

  // =====================================================
  // UI UPDATES
  // =====================================================

  updatePlayButton() {
    this.elements.playIcon.classList.toggle('hidden', this.isPlaying);
    this.elements.pauseIcon.classList.toggle('hidden', !this.isPlaying);
  }

  updateProgress() {
    const progress = this.words.length > 0
      ? ((this.currentIndex + 1) / this.words.length) * 100
      : 0;

    this.elements.progressFill.style.width = `${progress}%`;
    this.elements.progressText.textContent = `${this.currentIndex + 1} / ${this.words.length} words`;
  }

  showWelcome() {
    this.pause();
    this.words = [];
    this.currentIndex = 0;

    this.elements.welcomeState.classList.remove('hidden');
    this.elements.readingState.classList.add('hidden');
    this.elements.controlsSection.classList.add('hidden');
  }

  // =====================================================
  // SETTINGS
  // =====================================================

  toggleSettings(open = null) {
    const panel = this.elements.settingsPanel;
    const shouldOpen = open !== null ? open : !panel.classList.contains('open');
    panel.classList.toggle('open', shouldOpen);
  }

  async initTheme() {
    // Get system theme preference
    if (window.electronAPI) {
      const systemTheme = await window.electronAPI.getSystemTheme();
      this.applyTheme(systemTheme);
    }

    // Set active button
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === 'system');
    });
  }

  setTheme(theme) {
    this.theme = theme;

    // Update active button
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });

    if (theme === 'system') {
      // Use system preference
      if (window.electronAPI) {
        window.electronAPI.getSystemTheme().then(systemTheme => {
          this.applyTheme(systemTheme);
        });
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        this.applyTheme(prefersDark ? 'dark' : 'light');
      }
    } else {
      this.applyTheme(theme);
    }
  }

  applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
  }

  setFontSize(size) {
    this.fontSize = size;
    document.documentElement.setAttribute('data-font-size', size);

    // Update active button
    document.querySelectorAll('.font-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.size === size);
    });
  }

  // =====================================================
  // PASTE MODAL
  // =====================================================

  async showPasteModal() {
    this.elements.pasteModal.classList.remove('hidden');
    this.elements.pasteArea.value = '';
    this.elements.pasteArea.focus();

    // Try to auto-paste from clipboard
    if (window.electronAPI) {
      const clipboardText = await window.electronAPI.getClipboard();
      if (clipboardText) {
        this.elements.pasteArea.value = clipboardText;
        this.updatePasteWordCount();
      }
    }
  }

  hidePasteModal() {
    this.elements.pasteModal.classList.add('hidden');
    this.elements.pasteArea.value = '';
  }

  confirmPaste() {
    const text = this.elements.pasteArea.value.trim();
    if (text) {
      this.loadText(text, 'Pasted Text');
    }
  }

  updatePasteWordCount() {
    const text = this.elements.pasteArea.value;
    const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
    this.elements.pasteWordCount.textContent = `${wordCount} word${wordCount !== 1 ? 's' : ''}`;
  }

  // =====================================================
  // KEYBOARD SHORTCUTS
  // =====================================================

  handleKeydown(e) {
    // Ignore if typing in textarea
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') {
      return;
    }

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (this.words.length > 0) {
          this.togglePlayPause();
        }
        break;

      case 'ArrowLeft':
        e.preventDefault();
        this.setWPM(Math.max(100, this.baseWPM - 25));
        this.elements.wpmSlider.value = this.baseWPM;
        this.updateSliderFill();
        break;

      case 'ArrowRight':
        e.preventDefault();
        this.setWPM(Math.min(1000, this.baseWPM + 25));
        this.elements.wpmSlider.value = this.baseWPM;
        this.updateSliderFill();
        break;

      case 'KeyR':
        if (!e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          if (this.words.length > 0) {
            this.restart();
          }
        }
        break;

      case 'Escape':
        this.hidePasteModal();
        this.toggleSettings(false);
        break;
    }
  }
}

// Initialize the app
document.addEventListener('DOMContentLoaded', () => {
  window.rsvpReader = new RSVPReader();
});
