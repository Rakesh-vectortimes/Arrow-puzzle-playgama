import { Scene } from 'phaser';
import { bindAudio } from '../audio';
import { announceReady } from '../bridge';
import { FONT } from '../feel';
import { asset, loadCatalog } from '../level';
import { dp } from '../screen';
import { uiText } from '../widgets';

const CLIPS = ['tap', 'escape', 'wrong', 'level_complete', 'hint', 'button', 'lose'];

async function waitForFonts(): Promise<void> {
    try {
        const fonts = document.fonts;
        if (!fonts?.ready) return;
        await Promise.race([
            fonts.ready,
            new Promise<void>((resolve) => window.setTimeout(resolve, 800)),
        ]);
    } catch {
        /* Font loading must never block Boot. */
    }
}

export class Boot extends Scene {
    constructor() {
        super('Boot');
    }

    preload(): void {
        for (const clip of CLIPS) {
            this.load.audio(clip, asset(`sfx/${clip}.wav`));
        }
    }

    create(): void {
        this.cameras.main.setBackgroundColor('#f4f7fb');
        bindAudio(this);
        // Tell Playgama as soon as the first frame is up. Do not wait for
        // catalog / Home — the upload checker times out if audio or fetch is slow.
        announceReady();
        const label = uiText(this, this.scale.width / 2, this.scale.height / 2, 'Arrow Escape', {
            fontFamily: FONT,
            fontSize: `${dp(28)}px`,
            color: '#24344d',
            fontStyle: 'bold',
        }).setOrigin(0.5);
        const ready = Promise.all([
            waitForFonts(),
            Promise.race([
                loadCatalog(),
                new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
            ]),
        ]);
        void ready.finally(() => {
            label.destroy();
            if (this.scene.isActive()) this.scene.start('Home');
        });
    }
}
