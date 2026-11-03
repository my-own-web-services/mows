import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

// AutoSizer reports zero in jsdom; feed a fixed viewport (mirrors Chat.test).
import { vi } from "vitest";
vi.mock(`react-virtualized-auto-sizer`, () => ({
    default: ({
        children
    }: {
        children: (size: { width: number; height: number }) => React.ReactNode;
    }) => children({ width: 800, height: 600 })
}));

import Chat from "./Chat";
import type { ChatMessage, ChatUser } from "./types";

const USERS: Record<string, ChatUser> = {
    alice: { id: `alice`, name: `Alice` },
    bob: { id: `bob`, name: `Bob` }
};

const msg = (overrides: Partial<ChatMessage>): ChatMessage => ({
    id: `m1`,
    authorId: `alice`,
    body: ``,
    createdAt: Date.now(),
    ...overrides
});

describe(`Chat — rich media`, () => {
    it(`renders an image attachment inline and opens the full-screen lightbox on click`, () => {
        const messages = [
            msg({
                attachments: [
                    { id: `a1`, name: `photo.png`, url: `/img/photo.png`, mimeType: `image/png` }
                ]
            })
        ];
        render(<Chat messages={messages} users={USERS} currentUserId={`alice`} />);
        const trigger = screen.getByRole(`button`, { name: /open preview/i });
        const img = trigger.querySelector(`img`);
        expect(img).toHaveAttribute(`src`, `/img/photo.png`);
        expect(screen.queryByTestId(`chat-lightbox`)).toBeNull();
        fireEvent.click(trigger);
        const lightbox = screen.getByTestId(`chat-lightbox`);
        expect(lightbox).toBeInTheDocument();
        // Full-bleed overlay.
        expect(lightbox.className).toContain(`fixed`);
        expect(lightbox.className).toContain(`inset-0`);
    });

    it(`renders a voice attachment's transcript when done, and "transcribing" while pending`, () => {
        const done = render(
            <Chat
                messages={[
                    msg({
                        attachments: [
                            {
                                id: `v1`,
                                name: `voice.webm`,
                                url: `/a/v1`,
                                mimeType: `audio/webm`,
                                kind: `voice`,
                                transcript: `hello there`,
                                transcriptStatus: `done`
                            }
                        ]
                    })
                ]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        expect(screen.getByTestId(`chat-transcript`)).toHaveTextContent(`hello there`);
        done.unmount();

        render(
            <Chat
                messages={[
                    msg({
                        attachments: [
                            {
                                id: `v2`,
                                name: `voice.webm`,
                                url: `/a/v2`,
                                mimeType: `audio/webm`,
                                kind: `voice`,
                                transcriptStatus: `pending`
                            }
                        ]
                    })
                ]}
                users={USERS}
                currentUserId={`alice`}
                strings={{ transcribing: `Wird transkribiert…` }}
            />
        );
        // The pending note carries the localized string AND a subtle in-progress
        // affordance (`animate-pulse`, disabled under prefers-reduced-motion) so
        // it visibly reads as "currently transcribing", not a dead static line.
        const pending = screen.getByTestId(`chat-transcript-pending`);
        expect(pending).toHaveTextContent(`Wird transkribiert…`);
        expect(pending.className).toContain(`animate-pulse`);
        expect(pending.className).toContain(`motion-reduce:animate-none`);
    });

    it(`tones the pending transcript note for readability on an own (primary) bubble`, () => {
        // On the neutral other-bubble (rows/other) the note stays grey
        // (`text-muted-foreground`); on the own primary bubble it must switch to
        // the on-primary foreground so it stays legible against the brand fill.
        const other = render(
            <Chat
                layout={`bubbles`}
                messages={[
                    msg({
                        id: `vp-other`,
                        authorId: `bob`,
                        attachments: [
                            {
                                id: `vp1`,
                                name: `voice.webm`,
                                url: `/a/vp1`,
                                mimeType: `audio/webm`,
                                kind: `voice`,
                                transcriptStatus: `pending`
                            }
                        ]
                    })
                ]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        const otherNote = screen.getByTestId(`chat-transcript-pending`);
        expect(otherNote.className).toContain(`text-muted-foreground`);
        expect(otherNote.className).not.toContain(`text-primary-foreground`);
        other.unmount();

        render(
            <Chat
                layout={`bubbles`}
                messages={[
                    msg({
                        id: `vp-mine`,
                        authorId: `alice`,
                        attachments: [
                            {
                                id: `vp2`,
                                name: `voice.webm`,
                                url: `/a/vp2`,
                                mimeType: `audio/webm`,
                                kind: `voice`,
                                transcriptStatus: `pending`
                            }
                        ]
                    })
                ]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        const mineNote = screen.getByTestId(`chat-transcript-pending`);
        expect(mineNote.className).toContain(`text-primary-foreground/70`);
        expect(mineNote.className).not.toContain(`text-muted-foreground`);
    });

    it(`renders a generic file attachment as a download link`, () => {
        render(
            <Chat
                messages={[
                    msg({
                        attachments: [
                            {
                                id: `f1`,
                                name: `report.pdf`,
                                url: `/a/f1`,
                                mimeType: `application/pdf`
                            }
                        ]
                    })
                ]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        const link = screen.getByRole(`link`, { name: /report\.pdf/i });
        expect(link).toHaveAttribute(`href`, `/a/f1`);
        expect(link).toHaveAttribute(`download`);
    });

    it(`renders custom content via renderMessageExtra`, () => {
        render(
            <Chat
                messages={[msg({ id: `mx`, body: `see offer`, metadata: { offerId: 7 } })]}
                users={USERS}
                currentUserId={`alice`}
                renderMessageExtra={(m) =>
                    m.metadata?.offerId ? (
                        <div data-testid={`offer-card`}>Offer #{String(m.metadata.offerId)}</div>
                    ) : null
                }
            />
        );
        expect(screen.getByTestId(`offer-card`)).toHaveTextContent(`Offer #7`);
    });

    it(`merges the strings prop over the defaults`, () => {
        render(
            <Chat
                messages={[msg({ body: `hi` })]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                strings={{ sendButton: `Senden` }}
            />
        );
        expect(screen.getByRole(`button`, { name: `Senden` })).toBeInTheDocument();
    });
});

describe(`Chat — composer opt-ins`, () => {
    it(`shows the attach button only when enableAttachments is set`, () => {
        const { rerender } = render(
            <Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={() => {}} />
        );
        expect(screen.queryByTestId(`chat-composer-attach`)).toBeNull();
        rerender(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableAttachments
            />
        );
        expect(screen.getByTestId(`chat-composer-attach`)).toBeInTheDocument();
    });

    it(`shows the record button only when enableVoice is set`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableVoice
            />
        );
        expect(screen.getByTestId(`chat-composer-record`)).toBeInTheDocument();
    });

    it(`shows the emoji button only when enableEmojiPicker is set`, () => {
        const { rerender } = render(
            <Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={() => {}} />
        );
        expect(screen.queryByTestId(`chat-composer-emoji`)).toBeNull();
        rerender(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableEmojiPicker
            />
        );
        expect(screen.getByTestId(`chat-composer-emoji`)).toBeInTheDocument();
    });

    it(`inserts the picked emoji at the caret`, async () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableEmojiPicker
            />
        );
        const textarea = screen.getByRole(`textbox`) as HTMLTextAreaElement;
        fireEvent.change(textarea, { target: { value: `ab` } });
        fireEvent.click(screen.getByTestId(`chat-composer-emoji`));
        // The picker is lazy-loaded now — wait for its grid cells to resolve.
        const cells = await screen.findAllByTestId(`emoji-cell`);
        // Caret between 'a' and 'b'.
        textarea.setSelectionRange(1, 1);
        const cell = cells[0] as HTMLButtonElement;
        const emoji = cell.textContent ?? ``;
        expect(emoji.length).toBeGreaterThan(0);
        fireEvent.click(cell);
        expect(textarea.value).toBe(`a${emoji}b`);
    });

    it(`does not insert an emoji past maxBodyLength`, async () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableEmojiPicker
                maxBodyLength={2}
            />
        );
        const textarea = screen.getByRole(`textbox`) as HTMLTextAreaElement;
        fireEvent.change(textarea, { target: { value: `xy` } }); // already at the limit
        fireEvent.click(screen.getByTestId(`chat-composer-emoji`));
        const cells = await screen.findAllByTestId(`emoji-cell`);
        textarea.setSelectionRange(2, 2);
        fireEvent.click(cells[0] as HTMLButtonElement);
        expect(textarea.value).toBe(`xy`); // guard prevented the insert
    });

    it(`announces attachment errors with role="alert" and exposes a recording status region`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableAttachments
                enableVoice
                maxAttachmentBytes={4}
            />
        );
        // The recording status live region is always present for assistive tech.
        expect(screen.getByRole(`status`)).toBeInTheDocument();
        // No error alert until something fails.
        expect(screen.queryByRole(`alert`)).toBeNull();
        // Attaching an over-budget file surfaces an announced error.
        const fileInput = screen.getByTestId(`chat-composer-file-input`);
        const big = new File([new Uint8Array(100)], `big.png`, { type: `image/png` });
        fireEvent.change(fileInput, { target: { files: [big] } });
        expect(screen.getByRole(`alert`)).toBeInTheDocument();
    });
});

// TODO 20 — transcript info affordance + author editing.
describe(`Chat — transcript info + editing`, () => {
    const voiceMsg = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
        msg({
            id: `v1`,
            authorId: `alice`,
            attachments: [
                {
                    id: `att-9`,
                    name: `voice.webm`,
                    url: `/a/v1`,
                    mimeType: `audio/webm`,
                    kind: `voice`,
                    transcript: `hallo welt`,
                    transcriptStatus: `done`
                }
            ],
            ...overrides
        });

    it(`shows an info affordance whose popover explains why we transcribe`, async () => {
        const user = userEvent.setup();
        render(<Chat messages={[voiceMsg()]} users={USERS} currentUserId={`alice`} />);
        const info = screen.getByTestId(`chat-transcript-info`);
        expect(info).toHaveAttribute(`aria-label`, `About this transcript`);
        // Click-popover (not hover): the body may carry a clickable link, so it
        // must stay open on its own.
        await user.click(info);
        await waitFor(() => {
            const tips = screen.getAllByText(/no need to listen again/i);
            expect(tips.length).toBeGreaterThan(0);
        });
        // No link rendered unless the consumer supplies href + label.
        expect(screen.queryByTestId(`chat-transcript-info-link`)).toBeNull();
    });

    it(`renders a consumer-supplied link (e.g. privacy policy) inside the info popover`, async () => {
        const user = userEvent.setup();
        render(
            <Chat
                messages={[voiceMsg()]}
                users={USERS}
                currentUserId={`alice`}
                strings={{
                    transcriptInfoHref: `/datenschutz`,
                    transcriptInfoLinkLabel: `Privacy policy`
                }}
            />
        );
        await user.click(screen.getByTestId(`chat-transcript-info`));
        const link = await screen.findByTestId(`chat-transcript-info-link`);
        expect(link).toHaveAttribute(`href`, `/datenschutz`);
        expect(link).toHaveTextContent(`Privacy policy`);
    });

    it(`offers the edit pencil to the author when onEditTranscript is set (and not otherwise)`, () => {
        // No callback → no pencil.
        const noCb = render(
            <Chat messages={[voiceMsg()]} users={USERS} currentUserId={`alice`} />
        );
        expect(screen.queryByTestId(`chat-transcript-edit`)).toBeNull();
        noCb.unmount();

        // Callback + author is the current user → pencil present.
        render(
            <Chat
                messages={[voiceMsg({ authorId: `alice` })]}
                users={USERS}
                currentUserId={`alice`}
                onEditTranscript={() => {}}
            />
        );
        expect(screen.getByTestId(`chat-transcript-edit`)).toBeInTheDocument();
    });

    it(`hides the pencil for a non-author by default, shows it for staff via canEditTranscript`, () => {
        // Default predicate (own only): bob is not the author → no pencil.
        const def = render(
            <Chat
                messages={[voiceMsg({ authorId: `alice` })]}
                users={USERS}
                currentUserId={`bob`}
                onEditTranscript={() => {}}
            />
        );
        expect(screen.queryByTestId(`chat-transcript-edit`)).toBeNull();
        def.unmount();

        // Consumer grants staff access via an explicit predicate → pencil shows
        // even though bob is not the author.
        render(
            <Chat
                messages={[voiceMsg({ authorId: `alice` })]}
                users={USERS}
                currentUserId={`bob`}
                onEditTranscript={() => {}}
                canEditTranscript={() => true}
            />
        );
        expect(screen.getByTestId(`chat-transcript-edit`)).toBeInTheDocument();
    });

    it(`inline-edits a transcript and calls onEditTranscript(messageId, attachmentId, text)`, async () => {
        const user = userEvent.setup();
        const onEditTranscript = vi.fn();
        render(
            <Chat
                messages={[voiceMsg()]}
                users={USERS}
                currentUserId={`alice`}
                onEditTranscript={onEditTranscript}
            />
        );
        await user.click(screen.getByTestId(`chat-transcript-edit`));
        const textarea = screen.getByTestId(
            `chat-transcript-edit-textarea`
        ) as HTMLTextAreaElement;
        expect(textarea.value).toBe(`hallo welt`);
        fireEvent.change(textarea, { target: { value: `hallo, Welt!` } });
        await user.click(screen.getByTestId(`chat-transcript-save-edit`));
        expect(onEditTranscript).toHaveBeenCalledWith(`v1`, `att-9`, `hallo, Welt!`);
        // Editor closed after save.
        expect(screen.queryByTestId(`chat-transcript-edit-textarea`)).toBeNull();
    });

    it(`does not call onEditTranscript when the text is unchanged or emptied`, async () => {
        const user = userEvent.setup();
        const onEditTranscript = vi.fn();
        render(
            <Chat
                messages={[voiceMsg()]}
                users={USERS}
                currentUserId={`alice`}
                onEditTranscript={onEditTranscript}
            />
        );
        await user.click(screen.getByTestId(`chat-transcript-edit`));
        const textarea = screen.getByTestId(
            `chat-transcript-edit-textarea`
        ) as HTMLTextAreaElement;
        // Empty → treated as cancel.
        fireEvent.change(textarea, { target: { value: `   ` } });
        await user.click(screen.getByTestId(`chat-transcript-save-edit`));
        expect(onEditTranscript).not.toHaveBeenCalled();
        expect(screen.queryByTestId(`chat-transcript-edit-textarea`)).toBeNull();
    });

    it(`commits on Enter and cancels on Escape in the transcript editor`, async () => {
        const user = userEvent.setup();
        const onEditTranscript = vi.fn();
        render(
            <Chat
                messages={[voiceMsg()]}
                users={USERS}
                currentUserId={`alice`}
                onEditTranscript={onEditTranscript}
            />
        );
        // Escape closes without saving.
        await user.click(screen.getByTestId(`chat-transcript-edit`));
        const ta1 = screen.getByTestId(`chat-transcript-edit-textarea`);
        fireEvent.change(ta1, { target: { value: `changed a` } });
        fireEvent.keyDown(ta1, { key: `Escape` });
        expect(onEditTranscript).not.toHaveBeenCalled();
        expect(screen.queryByTestId(`chat-transcript-edit-textarea`)).toBeNull();

        // Enter commits.
        await user.click(screen.getByTestId(`chat-transcript-edit`));
        const ta2 = screen.getByTestId(`chat-transcript-edit-textarea`);
        fireEvent.change(ta2, { target: { value: `changed b` } });
        fireEvent.keyDown(ta2, { key: `Enter` });
        expect(onEditTranscript).toHaveBeenCalledWith(`v1`, `att-9`, `changed b`);
    });
});

// Nach dem Aufnehmen zeigte die Schreibleiste ein nacktes `<audio controls>` —
// also den Standard-Player des Browsers, in einer 200 px breiten Kachel. Vor
// dem Absenden sah man damit etwas voellig anderes als danach, und bedienbar
// war die Zeitleiste darin ohnehin nicht.
describe(`Chat — Vorschau einer Aufnahme`, () => {
    it(`zeigt den gestylten Player ueber die volle Breite statt des nativen Elements`, () => {
        const { container } = render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableAttachments
                enableVoice
            />
        );

        // jsdom kennt keine Objekt-URLs; die Vorschau braucht genau die.
        // Nicht zurueckgesetzt: Das Aufraeumen von React laeuft NACH dem Test
        // und ruft `revokeObjectURL` — ein zurueckgesetztes `undefined` liesse
        // den Abbau scheitern. Ein funktionierender Ersatz stoert niemanden.
        (URL as unknown as Record<string, unknown>).createObjectURL = () => `blob:test`;
        (URL as unknown as Record<string, unknown>).revokeObjectURL = () => undefined;

        const input = screen.getByTestId(`chat-composer-file-input`);
        const aufnahme = new File([new Uint8Array(8)], `aufnahme.webm`, {
            type: `audio/webm`
        });
        fireEvent.change(input, { target: { files: [aufnahme] } });

        const leiste = screen.getByTestId(`chat-composer-staged`);
        expect(
            leiste.querySelector(`audio[controls]`),
            `der native Browser-Player gehoert hier nicht hin`
        ).toBeNull();

        // Der gestylte Player wird nachgeladen; bis dahin steht nur der
        // Platzhalter. Geprueft wird deshalb die Zeile, die ihn traegt: Sie
        // muss die volle Breite belegen.
        const zeile = leiste.firstElementChild as HTMLElement | null;
        expect(zeile, `keine Vorschauzeile`).not.toBeNull();
        expect(
            zeile!.className,
            `eine Aufnahme braucht die ganze Zeile, nicht eine 200-px-Kachel`
        ).toContain(`w-full`);
        expect(container).toBeTruthy();
    });
});

// Das Drei-Punkte-Menue enthielt fuer die meisten Nachrichten genau EINEN
// Eintrag: „Antworten". Der Knopf dafuer steht aber direkt daneben und ist
// immer sichtbar — das Menue war damit ein zweiter Weg zum selben Ziel und
// sonst nichts. Hinein gehoert, was es nirgends sonst gibt.
describe(`Chat — Menue an einer Nachricht`, () => {
    const auf = async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole(`button`, { name: `More actions` }));
    };

    const basis = (extra: Record<string, unknown> = {}) => (
        <Chat
            messages={[
                {
                    id: `m1`,
                    authorId: `bob`,
                    body: `Guten Tag`,
                    createdAt: new Date(`2026-08-25T10:00:00Z`).getTime()
                }
            ]}
            users={USERS}
            currentUserId={`alice`}
            onSend={() => {}}
            {...extra}
        />
    );

    it(`bietet Text kopieren, Auswaehlen und Info — und NICHT Antworten`, async () => {
        const user = userEvent.setup();
        render(basis());
        await auf(user);

        expect(screen.getByText(`Copy text`)).toBeInTheDocument();
        expect(screen.getByText(`Select`)).toBeInTheDocument();
        expect(screen.getByText(`Info`)).toBeInTheDocument();
        expect(
            document.querySelector(`[data-chat-action="menu-reply"]`),
            `„Antworten" gehoert nicht ins Menue — der Knopf steht daneben`
        ).toBeNull();
    });

    it(`zeigt unter Info die Angaben, die sonst nirgends stehen`, async () => {
        const user = userEvent.setup();
        render(basis());
        await auf(user);
        await user.click(screen.getByText(`Info`));

        const info = await screen.findByTestId(`chat-message-info`);
        expect(info).toBeInTheDocument();
        // Die Kennung ist bei einer Rueckfrage das Einzige, was eindeutig ist.
        expect(info.textContent).toContain(`m1`);
        expect(info.textContent).toContain(`Bob`);
    });

    it(`startet die Mehrfachauswahl und zaehlt mit`, async () => {
        const user = userEvent.setup();
        render(
            <Chat
                messages={[
                    { id: `m1`, authorId: `bob`, body: `eins`, createdAt: 1 },
                    { id: `m2`, authorId: `bob`, body: `zwei`, createdAt: 2 }
                ]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
        // Menue der ersten Nachricht oeffnen.
        const menues = screen.getAllByRole(`button`, { name: `More actions` });
        await user.click(menues[0]!);
        await user.click(screen.getByText(`Select`));

        const leiste = await screen.findByTestId(`chat-selection-bar`);
        expect(leiste.textContent).toContain(`1 selected`);

        // Ein Klick auf die zweite Zeile nimmt sie dazu.
        const zeilen = screen.getAllByTestId(`chat-message`);
        await user.click(zeilen[1]!);
        expect(screen.getByTestId(`chat-selection-bar`).textContent).toContain(`2 selected`);

        // Und „Abbrechen" verlaesst den Modus.
        await user.click(screen.getAllByText(`Cancel`)[0]!);
        expect(screen.queryByTestId(`chat-selection-bar`)).toBeNull();
    });
});

// Nach dem Klick auf „Antworten" musste man noch einmal extra ins Schreibfeld
// klicken, bevor man tippen konnte.
describe(`Chat — Fokus nach Antworten`, () => {
    it(`setzt den Cursor ins Schreibfeld`, async () => {
        const user = userEvent.setup();
        render(
            <Chat
                messages={[{ id: `m1`, authorId: `bob`, body: `Hallo`, createdAt: 1 }]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
        const feld = screen.getByRole(`textbox`);
        expect(document.activeElement).not.toBe(feld);

        await user.click(screen.getByRole(`button`, { name: `Reply` }));

        // Der Fokus wandert erst im naechsten Bild (Radix gibt ihn sonst an den
        // Ausloeser zurueck).
        await waitFor(() => expect(document.activeElement).toBe(feld));
    });
});

// Eine fertige, aber LEERE Transkription (Stille, Rauschen, Musik) rendete gar
// nichts: Die Sprachnachricht stand ohne Text und ohne Erklaerung da — von
// „Transkription kaputt" nicht zu unterscheiden. Genau so wurde es gemeldet.
describe(`Chat — Transkription ohne Ergebnis`, () => {
    const voiceMitStatus = (status: string, transcript: string | null) => ({
        id: `v9`,
        authorId: `bob`,
        body: ``,
        createdAt: 1,
        attachments: [
            {
                id: `att-9`,
                name: `sprachprobe.wav`,
                url: `/a/v9`,
                mimeType: `audio/wav`,
                kind: `voice` as const,
                transcript,
                transcriptStatus: status as never
            }
        ]
    });

    it(`erklaert ein leeres Ergebnis, statt nichts zu zeigen`, () => {
        render(
            <Chat
                messages={[voiceMitStatus(`done`, ``)]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
        expect(screen.getByTestId(`chat-transcript-empty`)).toBeInTheDocument();
        expect(screen.getByTestId(`chat-transcript-empty`).textContent).toMatch(
            /no speech/i
        );
    });

    it(`zeigt den Hinweis NICHT, wenn ein Transkript vorliegt`, () => {
        render(
            <Chat
                messages={[voiceMitStatus(`done`, `hallo welt`)]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
        expect(screen.queryByTestId(`chat-transcript-empty`)).toBeNull();
        // Der Text steht im Transkript-Block der Nachricht (ggf. mit Zusatz-
        // Markup), deshalb ueber den Inhalt der Zeile pruefen.
        expect(screen.getByTestId(`chat-message`).textContent).toContain(`hallo welt`);
    });

    it(`zeigt waehrend der Arbeit den pulsierenden Platzhalter`, () => {
        render(
            <Chat
                messages={[voiceMitStatus(`pending`, null)]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
        const p = screen.getByTestId(`chat-transcript-pending`);
        expect(p).toBeInTheDocument();
        expect(p.className, `der Platzhalter muss als laufend erkennbar sein`).toContain(
            `animate-pulse`
        );
    });
});

// Beim Schreiben zeigte die Leiste an, worauf man antwortet — nach dem
// Absenden war der Bezug aus der Nachricht verschwunden. Und selbst wo er
// stand, war er ein stiller Kasten: „Worauf antwortet das?" liess sich nicht
// beantworten, ohne von Hand zu suchen.
describe(`Chat — Antwortbezug`, () => {
    const zwei = [
        { id: `m1`, authorId: `bob`, body: `die Ursprungsnachricht`, createdAt: 1 },
        { id: `m2`, authorId: `alice`, body: `die Antwort`, createdAt: 2, replyToId: `m1` }
    ];

    it(`zeigt den Bezug an der abgeschickten Nachricht`, () => {
        render(
            <Chat messages={zwei} users={USERS} currentUserId={`alice`} onSend={() => {}} />
        );
        const bezug = document.querySelector(`[data-chat-action="reply-jump"]`);
        expect(bezug, `der Bezug muss die Nachricht ueberleben`).not.toBeNull();
        expect(bezug!.textContent).toContain(`die Ursprungsnachricht`);
    });

    it(`springt bei einem Klick zur Ursprungsnachricht und laesst sie aufleuchten`, async () => {
        const user = userEvent.setup();
        render(
            <Chat messages={zwei} users={USERS} currentUserId={`alice`} onSend={() => {}} />
        );
        const bezug = document.querySelector(
            `[data-chat-action="reply-jump"]`
        ) as HTMLButtonElement;
        await user.click(bezug);

        await waitFor(() => {
            const leuchtend = document.querySelector(`[data-highlighted="true"]`);
            expect(leuchtend, `die Zeile muss kurz aufleuchten`).not.toBeNull();
            expect(leuchtend!.getAttribute(`data-message-id`)).toBe(`m1`);
        });
    });
});

// Nach JEDEM eingefuegten Emoji war der Picker zu — fuer das zweite musste man
// ihn neu oeffnen. Ursache war nicht der Picker selbst, sondern der eigene
// Fokuswechsel: `insertEmoji` setzt den Cursor zurueck ins Schreibfeld (richtig
// so, man will weiterschreiben), und Radix wertete das als Fokus AUSSERHALB des
// Popovers.
//
// Bei einer REAKTION ist das Gegenteil richtig: Man reagiert einmal, danach
// gehoert der Picker zu. Das war schon so und bleibt so.
describe(`Chat — Emoji-Picker bleibt beim Schreiben offen`, () => {
    it(`bleibt offen, wenn der Fokus ins eigene Schreibfeld zurueckwandert`, async () => {
        const user = userEvent.setup();
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                enableEmojiPicker
            />
        );
        await user.click(screen.getByTestId(`chat-composer-emoji`));
        expect(
            await screen.findByTestId(`chat-composer-emoji-popover`)
        ).toBeInTheDocument();

        // Genau der Vorgang, der es vorher zugemacht hat: Der Cursor wandert
        // ins Schreibfeld zurueck.
        const feld = screen.getByTestId(`chat-composer-input`);
        feld.focus();
        fireEvent.focusIn(feld);
        await new Promise((r) => setTimeout(r, 50));

        expect(
            screen.queryByTestId(`chat-composer-emoji-popover`),
            `der eigene Fokuswechsel darf den Picker nicht schliessen`
        ).not.toBeNull();
    });

    it(`schliesst den Reaktions-Picker nach der Auswahl`, async () => {
        const user = userEvent.setup();
        const onReact = vi.fn();
        render(
            <Chat
                messages={[{ id: `m1`, authorId: `bob`, body: `Hallo`, createdAt: 1 }]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
                onReact={onReact}
                availableReactions={[`👍`, `🎉`]}
            />
        );
        await user.click(screen.getByRole(`button`, { name: `React` }));
        const schnell = await screen.findByText(`👍`);
        await user.click(schnell);

        expect(onReact).toHaveBeenCalledWith(`m1`, `👍`);
        // Und der Picker ist danach zu — man reagiert genau einmal.
        await waitFor(() => {
            expect(screen.queryByText(`🎉`)).toBeNull();
        });
    });
});

// Anrufe waren im Verlauf gar nicht sichtbar. Ohne Eintrag ist ein Anruf
// hinterher spurlos — und ein VERPASSTER ueberhaupt nicht erkennbar. Genau das
// kennt man von jedem Messenger anders.
describe(`Chat — Anrufe im Verlauf`, () => {
    const anruf = (call: Record<string, unknown>, authorId = `alice`) => ({
        id: `c1`,
        authorId,
        body: ``,
        createdAt: new Date(`2026-08-25T14:30:00Z`).getTime(),
        call
    });

    const zeige = (m: unknown) =>
        render(
            <Chat
                messages={[m as never]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );

    it(`zeigt einen angenommenen ausgehenden Anruf mit Dauer`, () => {
        zeige(anruf({ outcome: `answered`, duration: 95, video: false }));
        const zeile = screen.getByTestId(`chat-call-label`);
        expect(zeile.textContent).toContain(`Outgoing call`);
        // 95 Sekunden = 1:35
        expect(zeile.textContent).toContain(`1:35`);
    });

    it(`zeigt einen eingehenden Anruf als solchen`, () => {
        zeige(anruf({ outcome: `answered`, duration: 5 }, `bob`));
        expect(screen.getByTestId(`chat-call-label`).textContent).toContain(`Incoming call`);
    });

    it(`hebt einen selbst verpassten Anruf hervor — einen eigenen nicht`, () => {
        const { unmount } = zeige(anruf({ outcome: `missed` }, `bob`));
        const fremd = screen.getByTestId(`chat-message`);
        expect(fremd.getAttribute(`data-call`)).toBe(`missed`);
        expect(
            fremd.querySelector(`.text-destructive`),
            `einen selbst verpassten Anruf muss man sehen`
        ).not.toBeNull();
        unmount();

        zeige(anruf({ outcome: `missed` }, `alice`));
        expect(
            screen.getByTestId(`chat-message`).querySelector(`.text-destructive`),
            `dass die Gegenseite nicht abgenommen hat, ist keine Warnung an mich`
        ).toBeNull();
    });

    it(`nennt Ablehnung und Fehlschlag beim Namen`, () => {
        const { unmount } = zeige(anruf({ outcome: `declined` }, `bob`));
        expect(screen.getByTestId(`chat-call-label`).textContent).toContain(`declined`);
        unmount();
        zeige(anruf({ outcome: `failed` }, `bob`));
        expect(screen.getByTestId(`chat-call-label`).textContent).toContain(`failed`);
    });

    it(`ist keine Blase: kein Antworten, kein Menue, keine Reaktion`, () => {
        zeige(anruf({ outcome: `answered`, duration: 10 }));
        // Ein Anruf ist ein EREIGNIS im Gespraech, kein Beitrag.
        expect(document.querySelector(`[data-chat-action="reply"]`)).toBeNull();
        expect(document.querySelector(`[data-chat-action="more"]`)).toBeNull();
        expect(document.querySelector(`[data-chat-action="open-reactions"]`)).toBeNull();
    });
});

// Ein serverseitiges Systemereignis (z. B. „Angebot angenommen") muss sich
// UNVERWECHSELBAR von einer getippten Nachricht mit demselben Wortlaut
// unterscheiden — sonst koennte ein Nutzer ein echtes Ereignis vortaeuschen.
describe(`Chat — Systemereignisse`, () => {
    const zeige = (m: unknown) =>
        render(
            <Chat
                messages={[m as never]}
                users={USERS}
                currentUserId={`alice`}
                onSend={() => {}}
            />
        );
    const basis = {
        id: `s1`,
        authorId: `alice`,
        body: `✅ Angebot angenommen: Website-Relaunch`,
        createdAt: new Date(`2026-08-25T14:30:00Z`).getTime()
    };

    it(`rendert ein systemEvent als zentrierte Notiz, nicht als Blase`, () => {
        zeige({ ...basis, systemEvent: true });
        const zeile = screen.getByTestId(`chat-message`);
        expect(zeile.getAttribute(`data-system-event`)).toBe(`true`);
        expect(screen.getByTestId(`chat-system-event-label`).textContent).toContain(
            `Angebot angenommen`
        );
        // Keine Beitrags-Affordanzen: kein Antworten, kein Menue, keine Reaktion.
        expect(document.querySelector(`[data-chat-action="reply"]`)).toBeNull();
        expect(document.querySelector(`[data-chat-action="more"]`)).toBeNull();
        expect(document.querySelector(`[data-chat-action="open-reactions"]`)).toBeNull();
    });

    it(`rendert denselben Wortlaut OHNE Flag als gewoehnliche Blase (Nachahmung erkennbar)`, () => {
        zeige({ ...basis, systemEvent: false });
        const zeile = screen.getByTestId(`chat-message`);
        // Keine Systemzeile — es ist eine normale Nachricht.
        expect(zeile.getAttribute(`data-system-event`)).toBeNull();
        expect(screen.queryByTestId(`chat-system-event-label`)).toBeNull();
        // Der Text steht im Verlauf, aber als gewoehnlicher Beitrag.
        expect(zeile.textContent).toContain(`Angebot angenommen`);
    });
});
