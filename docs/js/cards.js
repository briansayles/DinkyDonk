document.addEventListener('DOMContentLoaded', function () {
    const cards = document.querySelectorAll('.flip-card');

    cards.forEach(card => {
        card.addEventListener('click', function () {

            const wasFlipped = this.classList.contains('flipped');

            cards.forEach(c => {
                c.classList.remove('flipped');
            });

            if (!wasFlipped) {
                this.classList.add('flipped');
            }
        });
    });
});