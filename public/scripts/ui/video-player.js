/**
 * Video player component — manages the main video display.
 */
const VideoPlayer = (() => {
    const player = document.getElementById('video-player');
    const placeholder = document.getElementById('video-player-placeholder');

    function play(src) {
        player.src = src;
        player.style.display = 'block';
        placeholder.style.display = 'none';
        player.play().catch(() => {});
    }

    function clear() {
        player.pause();
        player.removeAttribute('src');
        player.style.display = 'none';
        placeholder.style.display = 'flex';
    }

    // Subscribe to state changes
    State.subscribe('currentVideo', (src) => {
        if (src) play(src);
        else clear();
    });

    return { play, clear };
})();
