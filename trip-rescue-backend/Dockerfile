FROM python:3.13-bookworm

WORKDIR /usr/app

RUN curl -fsSL grft.dev/get/gg | sh && dpkg -i /usr/app/gg.deb && rm -f /usr/app/gg.deb

COPY ./trip_rescue.py /usr/app/trip-rescue-service/
COPY ./pyproject.toml /usr/app/trip-rescue-service/

EXPOSE 80

CMD ["sh", "-c", "if [ -n \"$GC_PROJECT_KEY\" ]; then exec gg --modules ./trip-rescue-service/ --corsAllowedOrigins=* --projectKey \"$GC_PROJECT_KEY\"; else exec gg --modules ./trip-rescue-service/ --corsAllowedOrigins=*; fi"]
