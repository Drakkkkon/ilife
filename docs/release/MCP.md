# ChatGPT и iLife: инструменты моста

Рабочий мост `*.chatgpt.site` **не менялся и с 3.0.0 не проверялся**: доступа к нему нет. Ниже — исходники моста из этого комплекта, проверены на временном сервере (88 тестов вместе с остальной логикой). Все прежние вызовы сохранены.

| Область | Чтение | Запись | Чего не хватает |
|---|---|---|---|
| Задачи, календарь | `read_entries` | `task_add`, `task_done`, `day_card_set` | перенос срока, удаление |
| Проекты | — | — | нет раздела `projects` |
| Идеи, заметки | `read_entries` | `idea_add` | состояние, архив, изменение |
| Финансы | `finance_accounts`, `finance_categories`, `finance_stats`, `finance_price_history` | `finance_add`, `finance_update`, `finance_delete` | цели и вклады |
| Подписки | `finance_subscriptions` | — | добавить, записать оплату |
| Дневник | `read_entries` | `diary_append` | — |
| Работа | `read_entries` | `work_log` | итоги за период, план |
| Лекарства | `read_entries` | `medication_taken`, `prescription_note`, `doctor_order` | остатки |
| Самочувствие | `read_entries`, только при `health2` | `mood_add` | запись энергии и сна |

Прочее: `queue_status`, `shopping_add`, `movie_add`, `movie_update`, `habit_add`, `habit_mark`, `person_add`, `script_add`, `dnd_add`, `dnd_plot_patch`.

## Правила доступа (не ослаблены)

- Права отдельно на чтение, добавление, изменение и удаление каждого раздела.
- Любая запись ждёт вашего подтверждения в iLife. Для лекарств, документов врача, финансов, карточки дня и любых изменений и удалений режима «Без вопроса» нет.
- Документы врача, самочувствие, питание и книги закрыты, пока их не включить и на сервере (`ILIFE_HEALTH2=on`), и в iLife.

## Предлагаемое дополнение (не сделано, нужно согласие)

Новая возможность `caps: ["plan5"]`; старые клиенты её не видят.

| Инструмент | Поля (* обязательные) | Право |
|---|---|---|
| `projects_list` | `status` | чтение |
| `project_update` | `id*`, `status`, `version`, `progress`, `note` | изменение, вручную |
| `idea_state` | `id*`, `state*`, `archived` | изменение, вручную |
| `task_move` | `id*`, `date*`, `time` | изменение, вручную |
| `subscription_add` | `name*`, `amount*`, `currency*`, `period*`, `next*` | добавление, вручную |
| `subscription_paid` | `id*`, `date` | добавление, вручную; один раз за срок |
| `work_stats` | `from*`, `to*` | чтение |
| `wellness_add` | `date*`, `energy`, `sleep`, `hours` | добавление, вручную, только при `health2` |
