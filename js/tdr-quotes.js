(() => {
  'use strict';

  /**
   * Quotes Slider
   * Google Sheets + Simple Fade
   *
   * Bold and italic applied with Google Sheets
   * formatting carry over, in both columns.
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
  // SHEET FORMATTING
  // ------------------------------------------------------------

  /**
   * Converts one cell into safe HTML, adding the
   * bold and italic applied in Google Sheets.
   *
   * A cell has an overall format, plus optional "runs"
   * for parts of its text. Each run lasts until the
   * next one starts, and inherits any setting it
   * doesn't specify from the cell.
   */
  const parseCell = cell => {
    const text =
      cell?.formattedValue || '';

    const cellFormat =
      cell?.effectiveFormat?.textFormat || {};

    const runs = [
      ...(cell?.textFormatRuns || []),
    ];

    // Cover any text before the first run.
    if (!runs.length || runs[0].startIndex > 0) {
      runs.unshift({});
    }

    // Trim by position so run positions stay accurate.
    const trimStart =
      text.length - text.trimStart().length;

    const trimEnd =
      text.trimEnd().length;

    const html =
      runs
        .map((run, index) => {
          // The API omits startIndex when it's 0.
          const start =
            Math.max(run.startIndex || 0, trimStart);

          const end =
            Math.min(
              runs[index + 1]?.startIndex ?? text.length,
              trimEnd
            );

          if (start >= end) {
            return '';
          }

          let part =
            richText(text.slice(start, end));

          if (run.format?.italic ?? cellFormat.italic) {
            part = `<em>${part}</em>`;
          }

          if (run.format?.bold ?? cellFormat.bold) {
            part = `<strong>${part}</strong>`;
          }

          return part;
        })
        .join('');

    // Text without typed tags, for reading time.
    const plainText =
      text
        .replace(
          /<\/?(?:em|strong|i|b|br)\s*\/?>/gi,
          ' '
        )
        .trim();

    return {
      html,
      length: plainText.length,
    };
  };

  // ------------------------------------------------------------
  // GET QUOTES
  // ------------------------------------------------------------

  const getQuotes = async () => {
    /**
     * The simpler "values" endpoint returns plain text
     * only, so request cell data along with formatting.
     */
    const params =
      new URLSearchParams({
        ranges:
          `${config.sheetName}!A:B`,

        fields:
          'sheets.data.rowData.values(' +
          'formattedValue,' +
          'effectiveFormat.textFormat(bold,italic),' +
          'textFormatRuns(startIndex,format(bold,italic))' +
          ')',

        key:
          config.apiKey,
      });

    const url =
      `https://sheets.googleapis.com/v4/spreadsheets/` +
      `${config.sheetId}?${params}`;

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
      data.sheets?.[0]?.data?.[0]?.rowData || [];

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
        const quote =
          parseCell(row.values?.[0]);

        const author =
          parseCell(row.values?.[1]);

        return {
          quote: quote.html,
          author: author.html,
          length: quote.length,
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
     * parseCell() runs all sheet text through richText(),
     * which escapes everything first and only restores
     * our explicitly allowed formatting tags.
     */
    elements.quote.innerHTML =
      quote.quote;

    elements.author.innerHTML =
      quote.author;

    elements.author.hidden =
      !quote.author;
  };

    // ------------------------------------------------------------
  // RESERVE HEIGHT
  // ------------------------------------------------------------

  /**
   * Sizes the item to fit the tallest quote at the current
   * width, so the section doesn't change height (and shift
   * the page) as quotes of different lengths rotate in.
   *
   * Each quote is rendered into a hidden copy of the item
   * that has the same width as the real one.
   */
  const reserveHeight = () => {
    const { item } = elements;

    item.style.minHeight = '';

    const probe =
      item.cloneNode(true);

    probe.classList.remove('is-visible');
    probe.setAttribute('aria-hidden', 'true');

    Object.assign(probe.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      width: `${item.offsetWidth}px`,
      visibility: 'hidden',
      pointerEvents: 'none',
    });

    item.parentElement.appendChild(probe);

    const probeQuote =
      probe.querySelector('.quotes-slider__quote');

    const probeAuthor =
      probe.querySelector('.quotes-slider__author');

    let tallest = 0;

    for (const quote of quotes) {
      probeQuote.innerHTML = quote.quote;
      probeAuthor.innerHTML = quote.author;
      probeAuthor.hidden = !quote.author;

      tallest =
        Math.max(tallest, probe.offsetHeight);
    }

    probe.remove();

    item.style.minHeight = `${tallest}px`;
  };

  /**
   * Re-measure when the width changes (not on height-only
   * resizes, like a mobile toolbar showing or hiding).
   */
  let lastWidth = 0;
  let resizeFrame = null;

  const handleResize = () => {
    cancelAnimationFrame(resizeFrame);

    resizeFrame =
      requestAnimationFrame(() => {
        const width =
          elements.item.offsetWidth;

        if (width !== lastWidth) {
          lastWidth = width;
          reserveHeight();
        }
      });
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
    return Math.max(
      config.displayDuration,
      item.length * config.durationPerCharacter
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

      reserveHeight();
      lastWidth = elements.item.offsetWidth;

      window.addEventListener(
        'resize',
        handleResize
      );

      // Re-measure once web fonts finish loading,
      // since they can change line breaks.
      document.fonts?.ready.then(reserveHeight);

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