# Copias de seguridad cifradas de AMUEBLAPP

Para abrir una (pídeselo a Claude o en un ordenador con openssl):

    cat copia-AAAA-MM-DD.tar.gz.enc* | openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -out copia.tar.gz

La contraseña es la cadena de conexión de la base de datos (DATABASE_URL) con la que se hizo la copia.
