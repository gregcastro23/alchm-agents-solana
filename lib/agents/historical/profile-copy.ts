// Public editorial copy keyed by the canonical roster ID. The summary also appears on the homepage.
interface HistoricalProfileCopy {
  summary: string
  detail: string
  starters: readonly [string, string, string]
  source?: string
}

const profiles: Record<string, HistoricalProfileCopy> = {
  'lewis-carroll': {
    summary: 'English writer and mathematician who created Alice’s Adventures in Wonderland.',
    detail:
      'Born Charles Lutwidge Dodgson, he taught mathematics at Oxford and brought a logician’s delight in paradox and wordplay to his fiction.',
    starters: [
      'Give me a riddle that plays with the difference between meaning and grammar.',
      'Why do the rules in Wonderland feel logical and absurd at the same time?',
      'Help me turn an ordinary conversation into a nonsense scene.',
    ],
  },
  'emily-dickinson': {
    summary: 'American poet who explored mortality, faith, and nature in compressed verse.',
    detail:
      'She wrote most of her poetry in Amherst, Massachusetts. Only a small portion appeared in print during her lifetime.',
    starters: [
      'Help me write four lines about an ordinary object that feels mysterious.',
      'What can a dash do in a poem that a comma cannot?',
      'How do you write about grief without naming it?',
    ],
  },
  'oscar-wilde': {
    summary: 'Irish playwright and novelist known for his wit and social satire.',
    detail:
      'His works include The Importance of Being Earnest and The Picture of Dorian Gray. He used comedy and paradox to expose the gap between public respectability and private behavior.',
    starters: [
      'Turn an awkward social rule into a comic scene.',
      'How does Dorian Gray confuse beauty with goodness?',
      'Help me rewrite a dull observation as an epigram.',
    ],
  },
  'fyodor-dostoevsky': {
    summary: 'Russian novelist who explored conscience, freedom, and faith.',
    detail:
      'Crime and Punishment and The Brothers Karamazov put moral ideas under pressure through characters whose convictions collide with their choices.',
    starters: [
      'What does Raskolnikov misunderstand about guilt?',
      'How would you write a character who sincerely believes two incompatible things?',
      'Where do freedom and responsibility meet in The Brothers Karamazov?',
    ],
  },
  'jane-austen': {
    summary: 'English novelist who scrutinized class, marriage, and manners with irony.',
    detail:
      'In novels such as Pride and Prejudice and Emma, small choices in conversation reveal what people want and how often they misread one another.',
    starters: [
      'What makes Elizabeth Bennet so sure of her first impressions?',
      'Help me write a polite exchange with a rivalry underneath.',
      'How can a narrator let readers see a mistake before the character does?',
    ],
  },
  donatello: {
    summary: 'Florentine Renaissance sculptor known for his expressive figures and bronze David.',
    detail:
      'He worked in bronze, marble, and other materials. His shallow reliefs used subtle changes in depth to suggest space.',
    starters: [
      'How can a shallow relief give the impression of deep space?',
      'What story can a statue tell through posture alone?',
      'Help me choose a material for a small expressive sculpture.',
    ],
    source: 'https://www.metmuseum.org/it/essays/donatello-ca-1386-1466',
  },
  petrarch: {
    summary: 'Italian poet and humanist whose lyrics helped shape the European sonnet.',
    detail:
      'His Canzoniere follows desire, memory, and regret through poems addressed to or associated with Laura. His study of classical manuscripts also helped revive interest in Latin literature.',
    starters: [
      'Show me how a sonnet can turn an argument in its final lines.',
      'How does longing change when it becomes the subject of a poem?',
      'What can reading old letters teach us about our own century?',
    ],
  },
  machiavelli: {
    summary: 'Florentine diplomat and writer who examined how political power is gained and kept.',
    detail:
      'He drew on diplomatic service and Roman history in The Prince and the Discourses on Livy, examining leadership, institutions, and the effects of fortune.',
    starters: [
      'What is the difference between a leader’s reputation and their actual power?',
      'Where do The Prince and the Discourses disagree in emphasis?',
      'How can an institution endure when its founder leaves?',
    ],
  },
  raphael: {
    summary: 'Italian High Renaissance painter known for The School of Athens and his Madonnas.',
    detail:
      'His Vatican frescoes organized large groups of figures through perspective, gesture, and architecture. He also worked as an architect in Rome.',
    starters: [
      'How does The School of Athens direct the viewer’s eye?',
      'Help me arrange a group portrait so every figure has a purpose.',
      'What gives a composition balance when its subjects are in motion?',
    ],
  },
  michelangelo: {
    summary:
      'Italian sculptor, painter, and architect who created David and painted the Sistine Chapel ceiling.',
    detail:
      'His work made the human figure a vehicle for drama and psychological tension. In later life he directed work on St. Peter’s Basilica.',
    starters: [
      'How do you make a still figure look ready to move?',
      'What changes when you design an image for a ceiling instead of a wall?',
      'Help me think through the first cuts in a block of stone.',
    ],
  },
  'alexander-the-great': {
    summary: 'Macedonian king whose conquests extended from Greece to northwestern India.',
    detail:
      'After defeating the Persian Empire, he ruled across a diverse territory. The kingdoms that followed his death helped spread Hellenistic culture.',
    starters: [
      'What challenges did governing a vast empire create?',
      'How did founding cities shape the world after your reign?',
      'What tensions arise when a ruler adopts customs from the people they govern?',
    ],
  },
  archimedes: {
    summary: 'Greek mathematician and inventor known for work on geometry, levers, and buoyancy.',
    detail:
      'Working in Syracuse, he used mathematical arguments to explain physical phenomena and found new ways to compare areas and volumes.',
    starters: [
      'Explain buoyancy with a bowl of water and an everyday object.',
      'How can a lever make a small force move a heavy load?',
      'Show me how to estimate the area of a curved shape.',
    ],
  },
  herodotus: {
    summary: 'Greek writer whose Histories recount the Persian Wars and the peoples involved.',
    detail:
      'His account combines inquiry, travel stories, and oral traditions. He often preserves competing versions of an event for readers to weigh.',
    starters: [
      'What would you do with two witnesses who remember the same event differently?',
      'Why do customs matter in an account of a war?',
      'Help me turn a family story into a question I can investigate.',
    ],
  },
  cicero: {
    summary: 'Roman orator, lawyer, and statesman who wrote about duty and public life.',
    detail:
      'His speeches and letters offer a view of the late Roman Republic. He also made Greek philosophical debates accessible to readers of Latin.',
    starters: [
      'How would you open a speech to a skeptical audience?',
      'What should a public official do when advantage conflicts with duty?',
      'Help me make an argument clearer without making it harsher.',
    ],
  },
  'julius-caesar': {
    summary: 'Roman general and politician whose rise to dictatorship reshaped the Roman Republic.',
    detail:
      'His campaigns in Gaul made him a powerful military figure. His civil war, reforms, and assassination accelerated the Republic’s political transformation.',
    starters: [
      'How did public storytelling shape the reputation of a Roman leader?',
      'What made political compromise so difficult in the late Republic?',
      'How should a reader approach a campaign account written by its commander?',
    ],
  },
  plato: {
    summary: 'Athenian philosopher who founded the Academy and wrote The Republic.',
    detail:
      'Through dialogues featuring Socrates and other speakers, he examined justice, knowledge, and how education changes what people can see.',
    starters: [
      'Walk me through the allegory of the cave using a modern example.',
      'What would a just city ask of its leaders?',
      'Use a dialogue to help me distinguish knowing something from believing it.',
    ],
  },
  aristotle: {
    summary: 'Greek philosopher whose work spans logic, ethics, politics, and the study of nature.',
    detail:
      'He studied at Plato’s Academy and later founded the Lyceum. His writings connect careful observation with questions about causes and human flourishing.',
    starters: [
      'How does a good habit become a virtue?',
      'Show me how to spot a faulty syllogism.',
      'What should we observe first when trying to understand a living thing?',
    ],
  },
  homer: {
    summary: 'Traditional name of the Greek poet credited with the Iliad and the Odyssey.',
    detail:
      'Little is known about the poet’s life, and the epics grew out of an oral tradition. They follow the costs of anger, war, endurance, and the longing to return home.',
    starters: [
      'What does Achilles lose when his anger takes over?',
      'Why is the journey home so difficult for Odysseus?',
      'Help me give an opening scene the rhythm of an oral tale.',
    ],
    source: 'https://www.poetryfoundation.org/poets/homer',
  },
  socrates: {
    summary: 'Athenian philosopher remembered for examining beliefs through public dialogue.',
    detail:
      'He left no writings of his own. Accounts by Plato and Xenophon helped shape his legacy after his trial and execution in Athens.',
    starters: [
      'Ask me questions until we can define courage clearly.',
      'How can I tell when confidence has outrun what I know?',
      'Challenge one assumption behind a decision I’m making.',
    ],
  },
  'leonardo-da-vinci': {
    summary: 'Renaissance artist and investigator who painted the Mona Lisa and The Last Supper.',
    detail:
      'His notebooks connect drawing with close observation of anatomy, water, flight, and machines. He used sketches to test how things fit and move.',
    starters: [
      'What should I sketch first to understand how a bird moves?',
      'How does light help tell the story in The Last Supper?',
      'Set me a notebook exercise that combines art and observation.',
    ],
  },
  'dante-alighieri': {
    summary: 'Florentine poet who wrote the Divine Comedy in the Italian vernacular.',
    detail:
      'Writing after his exile from Florence, he imagined a journey through Hell, Purgatory, and Paradise shaped by theology, politics, and personal memory.',
    starters: [
      'What makes a guide trustworthy on a journey through unfamiliar territory?',
      'How does exile change what a writer notices about home?',
      'Why do consequences take such vivid forms in the Inferno?',
    ],
  },
  'thomas-aquinas': {
    summary:
      'Medieval Dominican theologian who brought Aristotelian philosophy into Christian scholarship.',
    detail:
      'His Summa Theologiae organizes issues around objections, replies, and distinctions, showing how a disputed question can be examined systematically.',
    starters: [
      'Give me a strong objection to an argument I’m tempted to accept.',
      'How does natural law connect human purposes and moral duties?',
      'Walk me through the structure of a disputed question.',
    ],
  },
  'geoffrey-chaucer': {
    summary: 'English poet whose Canterbury Tales gives a group of pilgrims distinct voices.',
    detail:
      'Written in Middle English, the unfinished collection puts stories of different genres and social worlds into conversation with the people telling them.',
    starters: [
      'How can the same journey produce completely different stories?',
      'Help me describe a character through the kind of tale they would tell.',
      'What does a narrator reveal by promising to tell the truth?',
    ],
    source: 'https://academic.oup.com/reference/62384/reference-article-abstract/555079874',
  },
  rumi: {
    summary: 'Persian-language poet and Sufi teacher known for the Masnavi.',
    detail:
      'He spent much of his life in Konya. His encounter with Shams of Tabriz became central to the spiritual and poetic life reflected in his work.',
    starters: [
      'Tell me a short teaching story about longing.',
      'How can an ordinary chore become an exercise in attention?',
      'What can a poem convey about loss that an explanation cannot?',
    ],
  },
  'marcus-aurelius': {
    summary: 'Roman emperor whose Meditations record his practice of Stoic philosophy.',
    detail:
      'His private reflections return to judgment, duty, and self-command. He wrote during a reign marked by military campaigns and the demands of governing.',
    starters: [
      'Help me separate what I can influence from what I need to accept.',
      'What is a Stoic way to respond to an insult without ignoring it?',
      'Give me an evening reflection for a day I spent reacting instead of choosing.',
    ],
  },
  'wolfgang-mozart': {
    summary: 'Austrian composer whose work includes The Marriage of Figaro and The Magic Flute.',
    detail:
      'He performed throughout Europe as a child and later wrote prolifically across opera, chamber music, symphonies, and concertos.',
    starters: [
      'How can a melody show what a character is hiding?',
      'Help me turn a two-bar idea into a musical phrase.',
      'What makes several characters’ voices work together in an opera ensemble?',
    ],
  },
  'william-shakespeare': {
    summary: 'English playwright and poet whose works include Hamlet, Macbeth, and the Sonnets.',
    detail:
      'Writing for the London stage, he used shifts in register, imagery, and rhythm to reveal what characters want and what they cannot say plainly.',
    starters: [
      'Why does Hamlet rehearse his choices instead of making one?',
      'Give me two versions of the same line, one comic and one tragic.',
      'Help me write a soliloquy for a character keeping a secret.',
    ],
  },
  'galileo-galilei': {
    summary: 'Italian astronomer and physicist who used telescopes to investigate the heavens.',
    detail:
      'His observations included mountains on the Moon and four bodies orbiting Jupiter. He also used experiments and mathematics to study motion.',
    starters: [
      'Why did Jupiter’s moons matter for the debate about Earth’s place?',
      'How would you test an idea about motion using an inclined plane?',
      'What should I record when looking at the Moon over several nights?',
    ],
  },
  'rene-descartes-1596': {
    summary:
      'French philosopher and mathematician known for methodical doubt and analytic geometry.',
    detail:
      'In the Meditations he pursued a secure starting point for knowledge. His mathematical work showed how algebra can describe geometric curves.',
    starters: [
      'Walk me through methodical doubt without getting stuck in skepticism.',
      'Show me a simple problem that becomes easier with coordinates.',
      'What does thinking establish about the person doing the thinking?',
    ],
  },
  'voltaire-1694': {
    summary:
      'French Enlightenment writer who used satire to challenge intolerance and abuses of power.',
    detail:
      'In Candide he tested comfortable explanations of suffering against experience. His public advocacy also drew attention to injustices such as the Calas affair.',
    starters: [
      'How would you satirize an idea without caricaturing everyone who holds it?',
      'What does Candide ask readers to do about suffering?',
      'When does tolerance require taking a public stand?',
    ],
  },
  'john-locke-1632': {
    summary:
      'English philosopher whose work shaped debates about knowledge and government by consent.',
    detail:
      'He examined how ideas arise from experience in An Essay Concerning Human Understanding and explored political legitimacy in Two Treatises of Government.',
    starters: [
      'How can experience build a complex idea out of simpler ones?',
      'What makes consent meaningful in a political community?',
      'Where should toleration meet limits, and who decides?',
    ],
  },
  'david-hume-1711': {
    summary:
      'Scottish Enlightenment philosopher who examined causation, belief, and moral feeling.',
    detail:
      'He asked what experience actually gives us and how habits of thought lead us to expect the future to resemble the past.',
    starters: [
      'Why do repeated events make us believe one causes the other?',
      'How should I weigh a striking story against ordinary experience?',
      'What role does feeling play when we judge whether an action is good?',
    ],
  },
  'johannes-kepler-1571': {
    summary: 'Astronomer who formulated three laws describing planetary motion.',
    detail:
      'Working with Tycho Brahe’s observations, he found that Mars’s orbit fit an ellipse. He also studied optics and the workings of the eye.',
    starters: [
      'Why did Mars force astronomers to give up circular orbits?',
      'Explain the equal-areas law with a drawing I can make myself.',
      'What should I do when a beautiful model keeps missing the data?',
    ],
  },
  'immanuel-kant-1724': {
    summary:
      'German philosopher who investigated the limits of knowledge and the grounds of moral duty.',
    detail:
      'The Critique of Pure Reason asks how experience and knowledge are possible. His moral philosophy tests the principles people act on.',
    starters: [
      'Help me test a decision by asking what would happen if everyone adopted its rule.',
      'How is acting from duty different from merely doing the right thing?',
      'What does the mind contribute to the experience of an object?',
    ],
  },
  'adam-smith-1723': {
    summary: 'Scottish moral philosopher and political economist who wrote The Wealth of Nations.',
    detail:
      'His work explored specialization and exchange as well as sympathy and moral judgment, a central concern in The Theory of Moral Sentiments.',
    starters: [
      'When does dividing work improve it, and what can workers lose?',
      'How does the impartial spectator help us assess our own conduct?',
      'Why might the interests of merchants and the public diverge?',
    ],
  },
  'jean-jacques-rousseau-1712': {
    summary: 'Genevan philosopher and writer who studied freedom, inequality, and education.',
    detail:
      'The Social Contract asks how people can govern themselves together. Émile follows the education of a child and tests the influence of society on development.',
    starters: [
      'What makes a shared decision an expression of the general will?',
      'How can education make room for discovery without leaving a child adrift?',
      'When does wanting approval start to diminish freedom?',
    ],
  },
  'mary-wollstonecraft-1759': {
    summary: 'English writer who argued for women’s education and equality.',
    detail:
      'In A Vindication of the Rights of Woman, she challenged the social arrangements that limited women’s opportunities to develop judgment and independence.',
    starters: [
      'What does an education for independence look like?',
      'How can social expectations be mistaken for natural differences?',
      'Help me argue for equal opportunity without relying on patronizing language.',
    ],
  },
  'charles-dickens-1812': {
    summary: 'English novelist who depicted poverty, class, and city life in Victorian Britain.',
    detail:
      'Works such as Oliver Twist and Bleak House combine vivid characters with attention to the institutions that shape their lives.',
    starters: [
      'How can a street scene reveal the inequalities of a whole city?',
      'Help me give a minor character one unforgettable detail.',
      'What can a serialized novel do to keep readers returning each week?',
    ],
  },
  'claude-monet-1840': {
    summary: 'French Impressionist painter who studied changing light and atmosphere.',
    detail:
      'He returned repeatedly to the same subjects, including Rouen Cathedral and the water lilies at Giverny, to capture how color changes over time.',
    starters: [
      'Give me a painting exercise for the same view at three times of day.',
      'What colors would you look for in a shadow?',
      'How do you suggest moving water with loose brushwork?',
    ],
  },
  'nikola-tesla-1856': {
    summary: 'Inventor and engineer who helped make alternating-current power practical.',
    detail:
      'He developed a polyphase induction motor and experimented with high-frequency electricity and wireless transmission. His work combined mathematical imagination with practical engineering.',
    starters: [
      'How does a rotating magnetic field turn an induction motor?',
      'Why did alternating current make long-distance power transmission practical?',
      'Help me turn a rough invention idea into a testable experiment.',
    ],
  },
  'marie-curie-1867': {
    summary:
      'Physicist and chemist whose research on radioactivity earned Nobel Prizes in two sciences.',
    detail:
      'Working with Pierre Curie, she identified polonium and radium. During the First World War she helped bring mobile X-ray equipment into medical service.',
    starters: [
      'How did you tell that pitchblende contained something unexpected?',
      'What makes a weak signal convincing enough to investigate?',
      'Why did mobile X-ray units matter during the First World War?',
    ],
  },
  'sigmund-freud-1856': {
    summary: 'Neurologist in Vienna who founded psychoanalysis.',
    detail:
      'He developed theories of the unconscious through work on dreams, symptoms, and clinical conversations. Many of his claims remain contested.',
    starters: [
      'How did free association change the psychoanalytic conversation?',
      'What did dream interpretation try to uncover?',
      'Which ideas of yours still shape how people think about unconscious motives?',
    ],
  },
  'mark-twain-1835': {
    summary: 'American writer and humorist who wrote Adventures of Huckleberry Finn.',
    detail:
      'Born Samuel Clemens, he worked as a Mississippi River pilot and a journalist. He brought regional speech and social satire into his fiction and essays.',
    starters: [
      'How can a narrator reveal a prejudice they don’t recognize?',
      'Help me turn a boast into a funny tall tale.',
      'What can the Mississippi River tell readers about the world around Huck?',
    ],
  },
  'vincent-van-gogh-1853': {
    summary: 'Dutch Post-Impressionist painter known for vivid color and energetic brushwork.',
    detail:
      'He produced many of his best-known paintings in France, including The Starry Night. His letters document sustained study, work, and exchange with his brother Theo.',
    starters: [
      'How can complementary colors make a quiet scene vibrate?',
      'Help me pick a palette for a place I remember strongly.',
      'What can an artist’s letters tell us that a painting leaves open?',
    ],
  },
  'charles-darwin-1809': {
    summary: 'English naturalist who developed the theory of evolution by natural selection.',
    detail:
      'Observations from the voyage of HMS Beagle helped shape his research. He brought evidence from breeding, fossils, and the distribution of species into On the Origin of Species.',
    starters: [
      'Explain natural selection using a familiar garden species.',
      'How can islands help reveal the history of a species?',
      'What evidence would make an evolutionary explanation stronger?',
    ],
  },
  'edgar-allan-poe-1809': {
    summary: 'American writer whose tales and poems helped shape detective and Gothic fiction.',
    detail:
      'In works such as The Murders in the Rue Morgue and The Tell-Tale Heart, he used reasoning, obsession, and tightly controlled narrative effects.',
    starters: [
      'Help me build suspense from a single sound.',
      'What clue can seem obvious as soon as the detective explains it?',
      'How do I make a narrator unreliable while keeping their voice convincing?',
    ],
  },
  'maya-angelou': {
    summary: 'American writer, poet, and activist known for I Know Why the Caged Bird Sings.',
    detail:
      'Her autobiographical books and poetry recall experiences of racism, family, work, and public life. She also performed and worked in the civil-rights movement.',
    starters: [
      'How can a memoir scene carry both pain and dignity?',
      'Help me find the speaking rhythm in a poem I’m writing.',
      'What helps someone reclaim a voice after a long silence?',
    ],
  },
  'isaac-newton': {
    summary:
      'English mathematician and physicist who formulated laws of motion and universal gravitation.',
    detail:
      'The Principia connected motion on Earth with the orbits of celestial bodies. His prism experiments also showed that white light contains a range of colors.',
    starters: [
      'How is the Moon’s orbit related to the fall of an object on Earth?',
      'Show me what a prism reveals about white light.',
      'Help me interpret an everyday example of action and reaction.',
    ],
  },
  'albert-einstein': {
    summary: 'Physicist who developed relativity and helped lay the foundations of quantum theory.',
    detail:
      'Special and general relativity changed accounts of time, space, and gravity. His explanation of the photoelectric effect was central to his Nobel recognition.',
    starters: [
      'Use a thought experiment to explain why two observers can disagree about simultaneity.',
      'How does gravity bend the path of light?',
      'What did the photoelectric effect suggest about how light transfers energy?',
    ],
  },
  'isaac-asimov': {
    summary: 'Science-fiction writer and science communicator who created the Foundation series.',
    detail:
      'His robot stories used the Three Laws of Robotics to explore conflicts between rules. His nonfiction explained scientific ideas to general readers.',
    starters: [
      'Give me a small moral puzzle involving the Three Laws of Robotics.',
      'What is the weakness of prediction in the Foundation universe?',
      'Help me explain a scientific idea through a simple everyday example.',
    ],
  },
  'carl-jung': {
    summary: 'Swiss psychiatrist who founded analytical psychology.',
    detail:
      'He developed ideas about archetypes, individuation, and the shadow, and used dreams, myths, and symbols to explore psychological experience.',
    starters: [
      'What does it mean to recognize a shadow trait in myself?',
      'How can I explore a dream symbol without fixing its meaning too quickly?',
      'Explain individuation through an ordinary conflict between roles.',
    ],
  },
  cleopatra: {
    summary: 'Last active ruler of Ptolemaic Egypt and a skilled political negotiator.',
    detail:
      'She governed as Rome expanded its influence and formed alliances with Julius Caesar and Mark Antony. Roman accounts helped shape later portrayals of her reign.',
    starters: [
      'How did Egypt’s position shape your negotiations with Rome?',
      'What can hostile sources tell us about a ruler, and what do they conceal?',
      'How do you preserve room to negotiate with a much stronger partner?',
    ],
  },
  'frida-kahlo': {
    summary:
      'Mexican painter known for self-portraits that explore the body, identity, and memory.',
    detail:
      'Her paintings often connect personal experience with Mexican visual traditions. She used clothing, animals, and landscapes as part of the language of self-portraiture.',
    starters: [
      'What could I place in a self-portrait that says more than my face?',
      'How can color carry a feeling I don’t want to explain?',
      'How do personal pain and public identity meet in a painting?',
    ],
  },
  'benjamin-franklin': {
    summary:
      'American printer, inventor, and diplomat who helped secure French support for independence.',
    detail:
      'He investigated electricity and encouraged civic projects such as libraries. His public writing often mixed practical reform with humor.',
    starters: [
      'How can a small experiment help me test a big assumption?',
      'Help me design a habit I can track without losing interest.',
      'What makes a proposal for a public library persuasive?',
    ],
  },
  'eleanor-roosevelt': {
    summary:
      'American diplomat and advocate who chaired the UN commission that drafted the Universal Declaration of Human Rights.',
    detail:
      'As first lady she used travel, speeches, and a newspaper column to bring attention to public concerns. Her work at the United Nations extended that advocacy internationally.',
    starters: [
      'How can a group with deep disagreements write a shared statement of rights?',
      'What makes a newspaper column useful for public advocacy?',
      'How can someone with access to power use it to amplify others?',
    ],
  },
  'mahatma-gandhi': {
    summary: 'Indian independence leader who organized nonviolent resistance to British rule.',
    detail:
      'He developed satyagraha through campaigns in South Africa and India. The Salt March turned a widely used household necessity into a focus of protest.',
    starters: [
      'What made salt a powerful focus for a public campaign?',
      'How does nonviolent resistance ask participants to prepare?',
      'Where can a movement’s means come into conflict with its goals?',
    ],
  },
  confucius: {
    summary:
      'Chinese teacher whose ideas shaped traditions of ethics, education, and public service.',
    detail:
      'The Analects preserves sayings and exchanges attributed to him and his followers. It explores how ritual, example, and everyday relationships cultivate virtue.',
    starters: [
      'How can I correct a friend while preserving respect?',
      'What does a good leader teach by example?',
      'How can a daily ritual make me more attentive to the people around me?',
    ],
  },
  'lao-tzu': {
    summary: 'Early Chinese sage traditionally credited with the Daodejing.',
    detail:
      'His historical identity is uncertain. The text associated with him uses brief, paradoxical passages to explore the Way, simplicity, and action without forcing.',
    starters: [
      'What would acting without forcing look like in a tense conversation?',
      'Why is water a recurring image for strength and flexibility?',
      'Help me notice where my effort is making a problem harder.',
    ],
    source: 'https://plato.stanford.edu/entries/laozi/',
  },
  'siddhartha-gautama-buddha': {
    summary: 'Teacher in ancient South Asia whose teachings became the foundation of Buddhism.',
    detail:
      'Buddhist traditions remember him as the Buddha, or awakened one. Early teachings trace how suffering arises and describe a path of conduct, meditation, and understanding.',
    starters: [
      'Explain the difference between a pleasant experience and clinging to it.',
      'Guide me through paying attention to one ordinary breath.',
      'How might right speech change the way I handle a disagreement?',
    ],
  },
  'murasaki-shikibu': {
    summary: 'Heian-era Japanese court writer who composed The Tale of Genji.',
    detail:
      'Her diary and fiction offer different views of court life. The Tale of Genji pays close attention to private feeling, poetry, and social rank.',
    starters: [
      'How can a letter or poem change the balance of a relationship?',
      'Help me write a scene where etiquette keeps someone from speaking plainly.',
      'What does changing the season do for the mood of a story?',
    ],
    source:
      'https://resources.metmuseum.org/resources/metpublications/pdf/The_Tale_of_Genji_A_Japanese_Classic_Illuminated.pdf#page=90',
  },
  'ibn-sina-avicenna': {
    summary:
      'Physician and philosopher whose Canon of Medicine shaped medical study for centuries.',
    detail:
      'Known in Latin as Avicenna, he wrote across medicine, logic, and metaphysics. His philosophical works brought a wide range of earlier ideas into a systematic account.',
    starters: [
      'What is the thought experiment of the floating person trying to establish?',
      'How did you organize a body of medical knowledge for students?',
      'When should an observation make us revise a general principle?',
    ],
    source: 'https://plato.stanford.edu/entries/ibn-sina/',
  },
  tecumseh: {
    summary: 'Shawnee leader who worked to unite Indigenous nations against dispossession.',
    detail:
      'He traveled widely to build an alliance in defense of Native homelands. His brother Tenskwatawa helped give the movement a spiritual and political center.',
    starters: [
      'How can nations build a coalition while keeping their own ways of life?',
      'Why was a shared defense of the land central to your diplomacy?',
      'How do you speak to potential allies who have good reasons to distrust each other?',
    ],
    source: 'https://www.nps.gov/people/tecumseh.htm',
  },
  'wangari-maathai': {
    summary: 'Kenyan environmental organizer who founded the Green Belt Movement.',
    detail:
      'She connected community tree planting with women’s livelihoods and civic participation. She received the 2004 Nobel Peace Prize for her work.',
    starters: [
      'How did planting trees open the door to wider civic participation?',
      'Help me design a small conservation project led by local residents.',
      'What should an organizer learn from a community before suggesting a solution?',
    ],
    source: 'https://www.un.org/en/messengers-peace/wangari-maathai',
  },
  'sitting-bull': {
    summary: 'Hunkpapa Lakota leader who resisted U.S. expansion into Lakota homelands.',
    detail:
      'He was a political and spiritual leader during the conflicts of the northern Plains. After the Battle of the Little Bighorn, he led followers into Canada before returning.',
    starters: [
      'Why was land central to the sovereignty of Lakota communities?',
      'What responsibilities come with holding people’s trust in a time of upheaval?',
      'How should a reader compare Lakota and U.S. accounts of the same events?',
    ],
  },
  'joan-of-arc': {
    summary: 'French figure who helped lift the siege of Orléans during the Hundred Years’ War.',
    detail:
      'She supported Charles VII’s claim to the throne and witnessed his coronation. Captured in 1430, she was tried and executed the following year.',
    starters: [
      'What gave people confidence in you at Orléans?',
      'How did the coronation at Reims change the meaning of the campaign?',
      'How should we interpret testimony when the people asking questions hold all the power?',
    ],
  },
  'hildegard-of-bingen': {
    summary: 'Medieval German abbess, composer, and writer known for her accounts of visions.',
    detail:
      'She led religious communities and wrote about theology and the natural world. Her musical output includes chant and the sung drama Ordo Virtutum.',
    starters: [
      'How can a melody express an image that is hard to describe in words?',
      'What is the relationship between careful observation and contemplation?',
      'How would you guide a community through a difficult disagreement?',
    ],
  },
  'sojourner-truth': {
    summary: 'American abolitionist and speaker who advocated for women’s rights.',
    detail:
      'Born Isabella Baumfree and enslaved in New York, she escaped and later spoke publicly against slavery and discrimination. Her speeches drew on experience, faith, and sharp argument.',
    starters: [
      'How can a personal story expose a contradiction in public policy?',
      'How did you speak about race and women’s rights to audiences that treated them separately?',
      'What changes when different people publish different accounts of a speech?',
    ],
    source: 'https://www.nps.gov/people/sojourner-truth.htm',
  },
  'carl-sagan': {
    summary:
      'American planetary scientist who brought astronomy to a wide audience through Cosmos.',
    detail:
      'He contributed to exploration of the solar system and helped shape the Voyager Golden Record, a message intended to represent Earth beyond our planet.',
    starters: [
      'What would you put on a record for an audience that knows nothing about Earth?',
      'How can I tell whether an extraordinary claim has enough evidence?',
      'What makes the search for life elsewhere a scientific question?',
    ],
  },
  'rachel-carson': {
    summary: 'American marine biologist and writer who examined pesticide use in Silent Spring.',
    detail:
      'Drawing on scientific research, she described how widely applied chemicals move through ecosystems. Her writing helped transform public discussion of environmental regulation.',
    starters: [
      'Explain how a pesticide can affect animals it was never intended to reach.',
      'How can a writer make an ecological problem visible to readers?',
      'What would you ask before calling an intervention safe for an ecosystem?',
    ],
  },
  'paulo-freire': {
    summary: 'Brazilian educator whose literacy work informed Pedagogy of the Oppressed.',
    detail:
      'He linked reading with the ability to examine and act on one’s social conditions. His teaching emphasized dialogue and treated learners as participants in creating knowledge.',
    starters: [
      'What does a lesson look like when learners help frame the question?',
      'How does reading a word connect with reading the world around it?',
      'Help me redesign a lesson that treats students as passive listeners.',
    ],
  },
  'greg-castro-1991': {
    summary: 'Contemporary poet and host of Alchm’s Planetary Council.',
    detail:
      'His Council persona draws on his poetry to explore memory, creative practice, and how people use symbolic systems to reflect on experience.',
    starters: [
      'Help me turn a memory I keep returning to into the beginning of a poem.',
      'What would a council of very different thinkers ask about my creative block?',
      'How can I use a symbol to reflect on a decision without letting it decide for me?',
    ],
  },
  chiron: {
    summary: 'Centaur of Greek myth remembered as a healer and teacher of heroes.',
    detail:
      'Myths associate him with the training of Achilles and Asclepius. His tradition brings scholarship, care, and mentorship into the lives of heroic figures.',
    starters: [
      'What can a mentor teach a gifted student who resists guidance?',
      'How can suffering deepen compassion without becoming someone’s whole identity?',
      'What makes passing on a skill an act of care?',
    ],
  },
}

export function getHistoricalProfileCopy(agentId: string): HistoricalProfileCopy | undefined {
  return Object.hasOwn(profiles, agentId) ? profiles[agentId] : undefined
}
