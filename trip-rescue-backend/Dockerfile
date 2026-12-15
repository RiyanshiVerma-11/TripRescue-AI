FROM python:3.13-bookworm

WORKDIR /usr/app

RUN curl -fsSL grft.dev/get/gg | sh && dpkg -i /usr/app/gg.deb && rm -f /usr/app/gg.deb

COPY ./trip_rescue.py /usr/app/trip-rescue-service/
COPY ./pyproject.toml /usr/app/trip-rescue-service/

EXPOSE 80

CMD ["gg", "--modules", "./trip-rescue-service/", "--corsAllowedOrigins=*"]
