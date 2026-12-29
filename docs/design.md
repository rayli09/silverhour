# Design

Silverhour looks like its logo. Silver light comes in through a pinhole and leaves golden. The page is dark, and light shows people where to look.

The values below are variables at the top of `web/site/style.css`. Use them instead of new ones.

## Rules

1. **The photo comes first.** The ground around it is a plain grey, `--ground`. No color, grain or glow touches the photo, because they would change how it looks.
2. **Light means "this one".** What is picked glows gold. Nothing else in the editor glows except slider thumbs and the main button. If everything shines, nothing does.
3. **Texture is grain and light.** No leather, chrome, wood or other fake materials. The camera and film pictures are the only objects.
4. **Simple enough to use without thinking.** Plain words, few controls, the rest behind "Fine-tune".

## Color

| Name | Value | For |
| --- | --- | --- |
| `--ground` | `#0b0b0b` | the page, and all around the photo |
| `--surface` | dark grey with grain | panels and dialogs |
| `--raised` | `#262627` | small things on a panel |
| `--ink`, `--soft`, `--faint` | warm whites | names, details, hints |
| `--silver` | `#b4c0c9` | where the light begins |
| `--gold` | `#ffc873` | rings around what is picked, and changed sliders |
| `--ember` | `#ff7a2e` | the glow around gold |

Silver turns to gold and then to ember, never the other way. The full beam is only on the start screen.

## Type

[Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk) for everything. Sentence case, no capitals for decoration.

| Size | Weight | For |
| --- | --- | --- |
| 60px, 42px on phones | 540 | the start screen |
| 17 to 20px | 560 | section names, dialogs, the logo |
| 15 to 16px | 560 | sliders, films, places |
| 12 to 14px | 400 | everything else |

## Shape

Panels and dialogs have 22px corners (`--sheet`), cards 14px (`--card`), small buttons 10px (`--round`). Main buttons are pills. The photo keeps its square corners. Panels float 14px from the edge on a desktop, and become a sheet at the bottom on a phone.

There is one main button on a screen or in a dialog's corner, in gold. Everything else is quiet. On a phone, anything to press is about 44px tall.

Icons are drawn on a 20px grid with a 1.5px line and round ends.

## Motion

Light comes up in a quarter of a second when something is picked. Nothing else moves by itself, and nothing moves for people who ask for less motion.

## Grain

`art/grain.py` draws `web/site/grain.webp`, a small tile that repeats. Dark specks are stronger than light ones, so it shows in the light and stays faint on the panels. It uses no blending, which is slow on phones.

## Effects

An effect is a tile that is on or off. Its choices appear below it only while it is on, with one slider. Kinds of light leak are shown on the person's own photo, never as names in a list.

## Classics

The nine classics come first: on the start screen, and as the first tab in the editor. Each is one tap and shows the person's own photo in that look, with its name and its film. A classic is a whole, so tapping another one, or a camera, leaves nothing of it behind.

## Recipes

What Silverhour makes is a recipe: an old camera and the film inside it, then what was changed by hand. Always write one the same way, `Leica M + Kodachrome 64`, with the changes after it. On the start screen each recipe is a card that shows the photo before and after, the camera, the film, and one button to use it.
