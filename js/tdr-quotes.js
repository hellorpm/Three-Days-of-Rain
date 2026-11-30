(() => {
  'use strict';

  /**
   * Quotes Slider
   * Google Sheets + Simple Fade
   *
   * Supported HTML entered directly into Google Sheets:
   *
   * <br>
   * <em>...</em>
   * <i>...</i>
   * <strong>...</strong>
   * <b>...</b>
   *
   * All other HTML is escaped for safety.
   */

  const MODULE = '[Quotes]';

  // ------------------------------------------------------------
  // CONFIG
  // ------------------------------------------------------------

  const config = {
    sheetId:
      '1C64FsfoxaKCvtEVciCeZi3yTnqryDbvtB3EdSzqNWqM',

    sheetName:
      'Quotes',

    apiKey:
      'AIzaSyDbiZYZBlzvpHdDUWtVs76H3akcKuD-qQE',

    // Minimum time each quote stays fully visible.
    displayDuration: 5000,

    // Reading time per character. Longer quotes
    // stay up longer than displayDuration.
    durationPerCharacter: 60,

    // Must roughly match CSS transition duration.
    fadeDuration: 700,

    // Give up on Google Sheets after this long.
    fetchTimeout: 8000,
  };

  // ------------------------------------------------------------
  // STATE
  // ------------------------------------------------------------

  let quotes = [];
  let currentIndex = 0;
  let timer = null;
  let elements = null;

  // Visitors who prefer reduced motion get no fade.
  const reducedMotion =
    window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );

  // ------------------------------------------------------------
  // SAFE RICH TEXT
  // ------------------------------------------------------------

  /**
   * Escape everything first, then restore only the
   * small list of HTML tags we explicitly allow.
   *
   * Examples:
   *
   * Powerful. <br>One of the finest plays of the year.
   *
   * <strong>Powerful.</strong>
   *
   * A <em>searing drama</em> that builds...
   */
  const richText = value => {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')

      // <em>, </em>, <i>, </i>,
      // <strong>, </strong>, <b>, </b>
      .replace(
        /&lt;(\/?(?:em|strong|i|b)\s*)&gt;/gi,
        '<$1>'
      )

      // <br>, <br/>, <br />
      .replace(
        /&lt;br\s*\/?&gt;/gi,
        '<br>'
      );
  };

  // ------------------------------------------------------------
  // GET QUOTES
  // ------------------------------------------------------------

  const getQuotes = async () => {
    const range =
      encodeURIComponent(
        `${config.sheetName}!A:B`
      );

    const url =
      `https://sheets.googleapis.com/v4/spreadsheets/` +
      `${config.sheetId}/values/${range}` +
      `?key=${encodeURIComponent(config.apiKey)}`;

    // Optional call: browsers without AbortSignal.timeout
    // fetch with no time limit instead of failing.
    const response =
      await fetch(url, {
        signal:
          AbortSignal.timeout?.(config.fetchTimeout),
      });

    if (!response.ok) {
      throw new Error(
        `Google Sheets request failed: ${response.status}`
      );
    }

    const data =
      await response.json();

    const rows =
      data.values || [];

    /**
     * First row contains:
     *
     * Column A: QUOTE | Column B: SOURCE
     *
     * So skip it.
     */
    return rows
      .slice(1)
      .map(row => {
        return {
          quote:
            String(row[0] || '').trim(),

          author:
            String(row[1] || '').trim(),
        };
      })
      .filter(item => item.quote);
  };

  // ------------------------------------------------------------
  // GET ELEMENTS
  // ------------------------------------------------------------

  /**
   * Returns null if the slider isn't on this page,
   * or if its markup is incomplete.
   */
  const getElements = () => {
    const container =
      document.querySelector(
        '#quotes-slider'
      );

    if (!container) {
      return null;
    }

    const found = {
      container,

      item:
        container.querySelector(
          '.quotes-slider__item'
        ),

      quote:
        container.querySelector(
          '.quotes-slider__quote'
        ),

      author:
        container.querySelector(
          '.quotes-slider__author'
        ),
    };

    if (Object.values(found).some(element => !element)) {
      console.warn(
        `${MODULE} Slider markup is incomplete.`,
        found
      );

      container.hidden = true;

      return null;
    }

    return found;
  };

  // ------------------------------------------------------------
  // RENDER QUOTE
  // ------------------------------------------------------------

  const renderQuote = quote => {
    /**
     * innerHTML is intentional here.
     *
     * richText() escapes everything first and only
     * restores our explicitly allowed formatting tags.
     */
    elements.quote.innerHTML =
      richText(quote.quote);

    elements.author.innerHTML =
      richText(quote.author);

    elements.author.hidden =
      !quote.author;
  };

  // ------------------------------------------------------------
  // SHOW FIRST QUOTE
  // ------------------------------------------------------------

  const showInitialQuote = () => {
    renderQuote(
      quotes[currentIndex]
    );

    elements.container.classList.remove(
      'is-loading'
    );

    /**
     * Allow the browser to paint the content
     * before fading it in.
     */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        elements.item.classList.add(
          'is-visible'
        );
      });
    });
  };

  // ------------------------------------------------------------
  // DISPLAY TIME
  // ------------------------------------------------------------

  const getDisplayTime = item => {
    // Don't count formatting tags as reading time.
    const text =
      item.quote.replace(
        /<\/?(?:em|strong|i|b|br)\s*\/?>/gi,
        ' '
      );

    return Math.max(
      config.displayDuration,
      text.length * config.durationPerCharacter
    );
  };

  // ------------------------------------------------------------
  // SCHEDULE NEXT QUOTE
  // ------------------------------------------------------------

  /**
   * The wait covers the current quote's fade-in
   * (if any) plus its time fully visible.
   */
  const scheduleNextQuote = () => {
    const fadeIn =
      reducedMotion.matches
        ? 0
        : config.fadeDuration;

    timer =
      window.setTimeout(
        nextQuote,
        fadeIn +
        getDisplayTime(quotes[currentIndex])
      );
  };

  // ------------------------------------------------------------
  // ADVANCE QUOTE
  // ------------------------------------------------------------

  const advanceQuote = () => {
    currentIndex =
      (currentIndex + 1) %
      quotes.length;

    renderQuote(
      quotes[currentIndex]
    );
  };

  // ------------------------------------------------------------
  // NEXT QUOTE
  // ------------------------------------------------------------

  const nextQuote = () => {
    // Switch instantly, with no blank gap.
    if (reducedMotion.matches) {
      advanceQuote();
      scheduleNextQuote();

      return;
    }

    // Fade current quote out.
    elements.item.classList.remove(
      'is-visible'
    );

    timer =
      window.setTimeout(() => {

        advanceQuote();

        // Fade new quote in.
        requestAnimationFrame(() => {
          elements.item.classList.add(
            'is-visible'
          );
        });

        scheduleNextQuote();

      }, config.fadeDuration);
  };

  // ------------------------------------------------------------
  // START ROTATION
  // ------------------------------------------------------------

  const startRotation = () => {
    stopRotation();

    // Restores the quote if we stopped mid fade-out.
    elements.item.classList.add(
      'is-visible'
    );

    scheduleNextQuote();
  };

  // ------------------------------------------------------------
  // STOP ROTATION
  // ------------------------------------------------------------

  const stopRotation = () => {
    window.clearTimeout(timer);

    timer = null;
  };

  // ------------------------------------------------------------
  // VISIBILITY
  // ------------------------------------------------------------

  const handleVisibility = () => {
    if (document.hidden) {
      stopRotation();
    } else {
      startRotation();
    }
  };

  // ------------------------------------------------------------
  // INIT
  // ------------------------------------------------------------

  const init = async () => {
    elements = getElements();

    if (!elements) {
      return;
    }

    const { container } = elements;

    container.classList.add(
      'is-loading'
    );

    try {

      quotes =
        await getQuotes();

      console.log(
        `${MODULE} Loaded ${quotes.length} quote(s).`
      );

      if (!quotes.length) {
        container.hidden = true;

        return;
      }

      currentIndex = 0;

      showInitialQuote();

      if (quotes.length > 1) {
        document.addEventListener(
          'visibilitychange',
          handleVisibility
        );

        // Don't start the clock in a background tab.
        if (!document.hidden) {
          scheduleNextQuote();
        }
      }

    } catch (error) {

      console.error(
        `${MODULE} Unable to load quotes.`,
        error
      );

      container.hidden = true;
    }
  };

  // ------------------------------------------------------------
  // START
  // ------------------------------------------------------------

  if (
    document.readyState === 'loading'
  ) {
    document.addEventListener(
      'DOMContentLoaded',
      init,
      {
        once: true,
      }
    );
  } else {
    init();
  }

})();