# Chinese document export font

NextChat Document SC is the static Regular (400) instance of **Noto Sans SC** distributed by Google Fonts. The full font covers 30,890 Unicode code points. The embedded name table retains Adobe’s copyright and SIL Open Font License notices. The complete upstream license accompanies the font in [OFL.txt](./OFL.txt).

The upstream revision is `2894aab31764f10f29c421bdfd2340d3b382d384`. The source TTF has SHA-256 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`. [Upstream Noto Sans SC files](https://github.com/google/fonts/tree/2894aab31764f10f29c421bdfd2340d3b382d384/ofl/notosanssc)

FontTools 4.69.1 instantiated the `wght` axis at 400 with timestamp recalculation disabled. The derivative uses the family name `NextChat Document SC`, Regular style, PostScript name `NextChatDocumentSC-Regular`, and the original Unicode mappings. The variable-style `STAT` table was removed.

| Asset                          |      Bytes | SHA-256                                                            |
| ------------------------------ | ---------: | ------------------------------------------------------------------ |
| NextChatDocumentSC-Common.ttf  |  2,635,172 | `306748b8b1e597d53a98293e6e3d6c632c3017799e1bd7542dbc76b45e14e857` |
| NextChatDocumentSC-Regular.ttf | 10,595,880 | `f4e836c11bc2eec51f8d3508618e94d3e4e408f1d1ac6df4f6b69b49f1da3fce` |

The common TTF was subset from the static full TTF with FontTools, preserving the family name, license and applicable layout features. The subset includes every valid GB2312 character and all code points supplied by the full font in these ranges: U+0000–052F, U+2000–27FF, U+2E80–31FF and U+FE00–FFEF. Its cmap contains 8,919 code points.

Both fonts were reopened with FontTools and the common font was also loaded with FreeType. The notice fixture's simplified Chinese and full-width punctuation are in the common font. The characters 體 and 龘 require the full font. U+20BB7 (𠮷) is absent from both, so a renderer must report it if it cannot be rendered.
