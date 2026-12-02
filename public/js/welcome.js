// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// The first note of a new vault, in the interface's language (its title and its Markdown). The syntax shown inside
// (callout types, table pipes, [[links]]) is the same in every language: it is what the reader types.

const en = {
  title: 'Welcome',
  text: `Your personal notebook, end-to-end encrypted.

## The basics
- Notes save themselves when you stop typing.
- **Ctrl+E** switches between editing and reading.
- **Ctrl+O** opens the quick note switcher.
- **Ctrl+N** creates a new note.
- Press **?** for help and every keyboard shortcut.
- Link notes with [[Another note]]: if it does not exist, it is created when you click it.

## Formatting
- [x] Task lists
- **Bold**, *italic*, ~~strikethrough~~ and ==highlight==
- \`inline code\` and code blocks

| Format | How to write it |
| --- | --- |
| Table | \`| a | b |\` and below it \`|---|---|\` |
| Callout | \`> [!tip] Title\` |
| Tag | #idea |

> [!tip] Callouts
> Use [!note], [!info], [!warning], [!danger], [!example]… and add - to fold them.

> [!info] Truly private
> The repository only holds unreadable files. Without your passphrase, nobody can read this.
`,
};

const es = {
  title: 'Bienvenida',
  text: `Tu cuaderno personal, cifrado de extremo a extremo.

## Lo básico
- Las notas se guardan solas cuando dejas de escribir.
- **Ctrl+E** cambia entre editar y leer.
- **Ctrl+O** abre el selector rápido de notas.
- **Ctrl+N** crea una nota nueva.
- Pulsa **?** para ver la ayuda y todos los atajos de teclado.
- Enlaza notas con [[Otra nota]]: si no existe, se crea al pulsarla.

## Formato
- [x] Listas de tareas
- **Negrita**, *cursiva*, ~~tachado~~ y ==resaltado==
- \`código en línea\` y bloques de código

| Formato | Cómo se escribe |
| --- | --- |
| Tabla | \`| a | b |\` y debajo \`|---|---|\` |
| Destacado | \`> [!tip] Título\` |
| Etiqueta | #idea |

> [!tip] Destacados
> Usa [!note], [!info], [!warning], [!danger], [!example]… y añade - para plegarlos.

> [!info] Privado de verdad
> En el repositorio solo hay archivos ilegibles. Sin tu frase de paso, nadie puede leer esto.
`,
};

const fr = {
  title: 'Bienvenue',
  text: `Votre carnet personnel, chiffré de bout en bout.

## L'essentiel
- Les notes s'enregistrent toutes seules quand vous arrêtez d'écrire.
- **Ctrl+E** bascule entre l'édition et la lecture.
- **Ctrl+O** ouvre le sélecteur rapide de notes.
- **Ctrl+N** crée une nouvelle note.
- Appuyez sur **?** pour l'aide et tous les raccourcis clavier.
- Reliez les notes avec [[Une autre note]] : si elle n'existe pas, elle est créée quand vous cliquez dessus.

## Mise en forme
- [x] Listes de tâches
- **Gras**, *italique*, ~~barré~~ et ==surligné==
- \`code en ligne\` et blocs de code

| Mise en forme | Comment l'écrire |
| --- | --- |
| Tableau | \`| a | b |\` et en dessous \`|---|---|\` |
| Encadré | \`> [!tip] Titre\` |
| Étiquette | #idee |

> [!tip] Encadrés
> Utilisez [!note], [!info], [!warning], [!danger], [!example]… et ajoutez - pour les replier.

> [!info] Vraiment privé
> Le dépôt ne contient que des fichiers illisibles. Sans votre phrase secrète, personne ne peut lire ceci.
`,
};

const pt = {
  title: 'Boas-vindas',
  text: `O seu caderno pessoal, cifrado de ponta a ponta.

## O essencial
- As notas guardam-se sozinhas quando para de escrever.
- **Ctrl+E** alterna entre editar e ler.
- **Ctrl+O** abre o seletor rápido de notas.
- **Ctrl+N** cria uma nota nova.
- Carregue em **?** para ver a ajuda e todos os atalhos de teclado.
- Ligue notas com [[Outra nota]]: se não existir, é criada quando clicar nela.

## Formatação
- [x] Listas de tarefas
- **Negrito**, *itálico*, ~~riscado~~ e ==destacado==
- \`código em linha\` e blocos de código

| Formatação | Como se escreve |
| --- | --- |
| Tabela | \`| a | b |\` e por baixo \`|---|---|\` |
| Destaque | \`> [!tip] Título\` |
| Etiqueta | #ideia |

> [!tip] Destaques
> Use [!note], [!info], [!warning], [!danger], [!example]… e acrescente - para os recolher.

> [!info] Privado a sério
> O repositório só contém ficheiros ilegíveis. Sem a sua frase-passe, ninguém consegue ler isto.
`,
};

const de = {
  title: 'Willkommen',
  text: `Dein persönliches Notizbuch, Ende-zu-Ende-verschlüsselt.

## Das Wichtigste
- Notizen speichern sich von selbst, sobald du aufhörst zu tippen.
- **Strg+E** wechselt zwischen Bearbeiten und Lesen.
- **Strg+O** öffnet den Schnellwechsler für Notizen.
- **Strg+N** erstellt eine neue Notiz.
- Drücke **?** für die Hilfe und alle Tastenkürzel.
- Verknüpfe Notizen mit [[Andere Notiz]]: Wenn sie noch nicht existiert, wird sie beim Anklicken erstellt.

## Formatierung
- [x] Aufgabenlisten
- **Fett**, *kursiv*, ~~durchgestrichen~~ und ==hervorgehoben==
- \`Inline-Code\` und Codeblöcke

| Format | So schreibst du es |
| --- | --- |
| Tabelle | \`| a | b |\` und darunter \`|---|---|\` |
| Hinweisbox | \`> [!tip] Titel\` |
| Tag | #idee |

> [!tip] Hinweisboxen
> Verwende [!note], [!info], [!warning], [!danger], [!example]… und füge - hinzu, um sie einklappbar zu machen.

> [!info] Wirklich privat
> Das Repository enthält nur unlesbare Dateien. Ohne deine Passphrase kann niemand das hier lesen.
`,
};

const it = {
  title: 'Benvenuto',
  text: `Il tuo taccuino personale, cifrato end-to-end.

## Le basi
- Le note si salvano da sole quando smetti di scrivere.
- **Ctrl+E** passa tra modifica e lettura.
- **Ctrl+O** apre il selettore rapido delle note.
- **Ctrl+N** crea una nuova nota.
- Premi **?** per la guida e tutte le scorciatoie da tastiera.
- Collega le note con [[Un'altra nota]]: se non esiste, viene creata quando ci fai clic.

## Formattazione
- [x] Elenchi di attività
- **Grassetto**, *corsivo*, ~~barrato~~ ed ==evidenziato==
- \`codice in linea\` e blocchi di codice

| Formato | Come si scrive |
| --- | --- |
| Tabella | \`| a | b |\` e sotto \`|---|---|\` |
| Riquadro | \`> [!tip] Titolo\` |
| Tag | #idea |

> [!tip] Riquadri
> Usa [!note], [!info], [!warning], [!danger], [!example]… e aggiungi - per comprimerli.

> [!info] Davvero privato
> Il repository contiene solo file illeggibili. Senza la tua passphrase, nessuno può leggere questo testo.
`,
};

const zh = {
  title: '欢迎',
  text: `你的个人笔记本，端到端加密。

## 基础
- 停止输入后，笔记会自动保存。
- **Ctrl+E** 在编辑和阅读之间切换。
- **Ctrl+O** 打开快速笔记切换器。
- **Ctrl+N** 新建笔记。
- 按 **?** 查看帮助和所有键盘快捷键。
- 用 [[另一条笔记]] 链接笔记：如果它不存在，点击时会自动创建。

## 格式
- [x] 任务列表
- **粗体**、*斜体*、~~删除线~~ 和 ==高亮==
- \`行内代码\` 和代码块

| 格式 | 写法 |
| --- | --- |
| 表格 | \`| a | b |\`，下一行写 \`|---|---|\` |
| 标注 | \`> [!tip] 标题\` |
| 标签 | #想法 |

> [!tip] 标注
> 可使用 [!note]、[!info]、[!warning]、[!danger]、[!example]…，加上 - 即可折叠。

> [!info] 真正私密
> 仓库中只保存无法读取的文件。没有你的密码短语，任何人都无法阅读这些内容。
`,
};

const ja = {
  title: 'ようこそ',
  text: `エンドツーエンドで暗号化された、あなた専用のノートブック。

## 基本
- ノートは入力を止めると自動で保存されます。
- **Ctrl+E** で編集と閲覧を切り替えます。
- **Ctrl+O** でノートのクイック切り替えを開きます。
- **Ctrl+N** で新しいノートを作成します。
- **?** を押すと、ヘルプとすべてのキーボードショートカットを表示します。
- [[別のノート]] でノートをリンクします。存在しないノートは、クリックすると作成されます。

## 書式
- [x] タスクリスト
- **太字**、*斜体*、~~取り消し線~~、==ハイライト==
- \`インラインコード\` とコードブロック

| 書式 | 書き方 |
| --- | --- |
| 表 | \`| a | b |\` とその下に \`|---|---|\` |
| コールアウト | \`> [!tip] タイトル\` |
| タグ | #アイデア |

> [!tip] コールアウト
> [!note]、[!info]、[!warning]、[!danger]、[!example]… を使います。- を付けると折りたためます。

> [!info] 本当にプライベート
> リポジトリにあるのは読み取れないファイルだけです。パスフレーズがなければ、誰もこれを読めません。
`,
};

export const WELCOMES = { en, es, fr, pt, de, it, zh, ja };
