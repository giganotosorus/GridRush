Je veux créer une app en utilisant le wordbomb-sdk en TypeScript, essaie d'utiliser à bon escient la programmation orientée objet.

Je veux créer un jeu qui se base sur les dictionnaires du jeu

Le principe du jeu c'est qu'il y aurait une grille de lettres 4x4 et il faut relier ces lettres pour faire des mots présents dans le dico.
Tous les joueurs ont la même grille, chaque mot placé fait augmenter son score, tous les joueurs peuvent voir le score des autres en haut.
Tout en bas on voit la liste des mots qu'on a placé.
Il y a une lettre avec une couleur différente par grille parmi les plus rare du dictionnaire en question qui fait +3 points si on fait un mot avec elle.

Le détail des points fonctionne comme ceci
3 lettres = 1 points
4 lettres = 6 points
5 lettres = 8 points
6 lettres = 10 points
7 lettres = 12 points
8 lettres ou + = 14 points

Après la partie il y a un récap des mots placés par chacun des joueurs et celui avec le moins de points est éliminé jusqu'à ce qu'il en reste qu'un.
Ne laisse rien au hasard et pose moi des questions si tu dois faire des choix pour ton implémentation